// 문구 흐름 판단(순수 함수). DB 읽기·쓰기와 cron·API 연결은 호출하는 쪽(Worker)이 한다.
//
// 사전 생성 cron(한국 09:00~18:00, 1분마다):
//   1. 오늘 남은 AI 호출 수 → pregenBatchLimit
//   2. 후보 조회 → pickPregenTargets
//   3. 대상마다 generatePregenCopies → nextPregenState 로 상태 저장(성공이면 문구 두 개도 저장)
//
// 문구 조회(/api/copy):
//   저장된 문구가 없으면 resolveCopy → shouldSave 면 결과를 저장(다음 조회부터 그대로 반환).

import { addDays, daysBetween } from "../shared/day.ts";
import { pickFallback } from "./fallback.ts";
import { isCaptionAllowed } from "./filter.ts";
import { fromPregen, generateRealtimeCopy } from "./generate.ts";
import { sameDayCopy } from "./sameDay.ts";
import type {
	CopyContext,
	CopyDeps,
	CopyKind,
	CopyResult,
	CopyText,
	PraiseStyle,
	PregenCopyResult,
	Progress,
	RealtimeCopyInput,
} from "./types.ts";

/** cron 실행 1회에 사전 생성하는 최대 인원(실행 1회의 외부 호출 한도 50 안에서 여유 있게) */
export const PREGEN_BATCH_SIZE = 20;
/** 사전 생성 실패 시 다시 고르는 최대 횟수(처음 포함) */
export const PREGEN_MAX_ATTEMPTS = 3;
/** 마지막 접속 판정일이 오늘에서 며칠 전까지면 대상인지(2 = 그제 이후) */
export const PREGEN_ACTIVE_DAYS = 2;

// ── 진행 현황 ───────────────────────────────────────────

/**
 * 문구를 쓸 그날 기준 진행 현황.
 * successDays·streak 은 전날까지 확정된 값을 넘긴다(판정 확정 전인 그날은 넣지 않는다).
 */
export function progressOf(
	goal: { startDate: string; endDate: string },
	judgeDate: string,
	confirmed: { successDays: number; streak: number },
): Progress {
	return {
		dayIndex: daysBetween(goal.startDate, judgeDate) + 1,
		joinedDays: daysBetween(goal.startDate, goal.endDate) + 1,
		successDays: confirmed.successDays,
		streak: confirmed.streak,
	};
}

/** 확정된 판정 한 건 */
export interface JudgmentRow {
	judgeDate: string;
	success: boolean;
}

/** 그날의 전날까지 확정된 성공 일수와 연속 성공 일수(그날 이후 판정은 무시) */
export function confirmedProgressOf(
	judgments: readonly JudgmentRow[],
	judgeDate: string,
): { successDays: number; streak: number } {
	const before = judgments.filter((j) => j.judgeDate < judgeDate);
	const successDays = before.filter((j) => j.success).length;
	const byDate = new Map(before.map((j) => [j.judgeDate, j.success]));
	let streak = 0;
	for (let d = addDays(judgeDate, -1); byDate.get(d) === true; d = addDays(d, -1)) streak++;
	return { successDays, streak };
}

// ── 하루 AI 상한 ────────────────────────────────────────

export interface AiBudget {
	/** 오늘(판정일) 지금까지 부른 AI 호출 수(사전 생성 + 실시간) */
	used: number;
	/** 하루 상한(AI_DAILY_CAP) */
	cap: number;
	/** AI 를 부를 수 있는지(OpenAI 키 있음) */
	enabled: boolean;
}

/** 이번 cron 실행에서 사전 생성할 수 있는 인원(1인 1호출) */
export function pregenBatchLimit(b: AiBudget): number {
	if (!b.enabled) return 0;
	return Math.max(0, Math.min(PREGEN_BATCH_SIZE, b.cap - b.used));
}

// ── 사전 생성 대상·상태 ─────────────────────────────────

/**
 * 그날 사전 생성 상태.
 * none: 아직 / done: 문구 두 개 저장됨 / failed: 실패, 상한 전이면 다음 실행에서 다시 /
 * blocked: 입력 검사 탈락 — 다시 불러도 같으므로 더 고르지 않는다
 */
export type PregenStatus = "none" | "done" | "failed" | "blocked";

export interface PregenState {
	status: PregenStatus;
	/** 실제로 AI 를 부른 횟수 */
	attempts: number;
}

export const PREGEN_INITIAL: PregenState = { status: "none", attempts: 0 };

/** 사전 생성 후보(사람 1명). 목표 문장 등 문구 재료는 대상으로 고른 뒤에 읽는다. */
export interface PregenCandidate {
	userId: string;
	/** 목표 시작·끝 판정일 */
	startDate: string;
	endDate: string;
	/** 마지막 접속 판정일(접속 기록이 없으면 null) */
	lastSeenDate: string | null;
	/** 오늘 이미 체크했는지 — 했으면 재생성·조회 시점 생성이 맡는다 */
	checkedToday: boolean;
	/** 오늘 사전 생성 상태(행이 없으면 PREGEN_INITIAL) */
	pregen: PregenState;
}

/**
 * 오늘 사전 생성 대상인지.
 * 참여 기간 중 + 오늘 아직 체크 안 함 + 마지막 접속이 그제 이후 + 아직 문구 없음 + 재시도 상한 전.
 */
export function isPregenTarget(c: PregenCandidate, today: string): boolean {
	if (daysBetween(c.startDate, today) < 0 || daysBetween(today, c.endDate) < 0) return false;
	if (c.checkedToday) return false;
	if (c.lastSeenDate === null || daysBetween(c.lastSeenDate, today) > PREGEN_ACTIVE_DAYS) return false;
	if (c.pregen.status === "done" || c.pregen.status === "blocked") return false;
	return c.pregen.attempts < PREGEN_MAX_ATTEMPTS;
}

/** 대상만 골라 최근 접속순으로 limit 명. 같은 날 접속이면 시도가 적은 사람 먼저. */
export function pickPregenTargets<C extends PregenCandidate>(
	candidates: readonly C[],
	today: string,
	limit: number = PREGEN_BATCH_SIZE,
): C[] {
	return candidates
		.filter((c) => isPregenTarget(c, today))
		.sort(
			(a, b) =>
				(b.lastSeenDate ?? "").localeCompare(a.lastSeenDate ?? "") ||
				a.pregen.attempts - b.pregen.attempts ||
				a.userId.localeCompare(b.userId),
		)
		.slice(0, Math.max(0, limit));
}

/** 사전 생성 결과로 다음 상태. ai_off 는 AI 를 부르지 않았으므로 시도 횟수를 늘리지 않는다. */
export function nextPregenState(prev: PregenState, result: PregenCopyResult): PregenState {
	const attempts = prev.attempts + result.aiCalls;
	if (result.ok) return { status: "done", attempts };
	if (result.reason === "input_blocked") return { status: "blocked", attempts };
	if (result.reason === "ai_off") return { ...prev };
	return { status: "failed", attempts };
}

/** 사전 생성 운영 지표(판정일별로 더해서 저장). 사용자 정보는 넣지 않는다. */
export interface PregenMetrics {
	/** 이번에 처리한 인원 */
	processed: number;
	succeeded: number;
	failed: number;
	blocked: number;
	/** 상한·키 없음으로 AI 를 안 부른 인원 */
	skipped: number;
	/** 실패 이유별 인원(input_blocked·ai_off 제외) */
	timeout: number;
	aiError: number;
	badOutput: number;
	aiCalls: number;
}

export const EMPTY_PREGEN_METRICS: PregenMetrics = {
	processed: 0,
	succeeded: 0,
	failed: 0,
	blocked: 0,
	skipped: 0,
	timeout: 0,
	aiError: 0,
	badOutput: 0,
	aiCalls: 0,
};

/** 사전 생성 결과들을 지표로 합친다. base 에 그날 누적값을 넘기면 이어서 더한다. */
export function tallyPregen(results: readonly PregenCopyResult[], base: PregenMetrics = EMPTY_PREGEN_METRICS): PregenMetrics {
	const m = { ...base };
	for (const r of results) {
		m.processed++;
		m.aiCalls += r.aiCalls;
		if (r.ok) {
			m.succeeded++;
			continue;
		}
		switch (r.reason) {
			case "input_blocked":
				m.blocked++;
				break;
			case "ai_off":
				m.skipped++;
				break;
			case "timeout":
				m.failed++;
				m.timeout++;
				break;
			case "ai_error":
				m.failed++;
				m.aiError++;
				break;
			case "bad_output":
				m.failed++;
				m.badOutput++;
				break;
		}
	}
	return m;
}

// ── 문구 조회(/api/copy) ────────────────────────────────

/**
 * 문구 조회 시점의 상태(사람 1명, 판정일 하루).
 * praise: 그날 체크함 / roast: 그날 체크 안 해서 실패 확정(다음 판정일부터), 또는 그날 본인이 실패로 남김(sameDay)
 */
export interface CopyRequest {
	kind: CopyKind;
	/** 그 판정일 기준 문구 재료 */
	context: CopyContext;
	/** 이미 보여준(저장된) 문구. 있으면 그대로 돌려준다 — 재생성 금지 */
	stored?: CopyResult;
	/** 같은 종류의 사전 생성 문구 */
	pregen?: CopyText;
	/** 한 줄 기록(praise 만) */
	note?: string;
	/** 체크 시각(praise 만, 서버가 저장한 epoch ms) */
	checkedAt?: number;
	/** 공용 문구를 고를 seed(fallbackSeed(userId, judgeDate)) */
	fallbackSeed?: number;
	/** 한 줄 기록이 있는 칭찬의 스타일을 정해 둔다(로컬 개발 도구용) */
	praiseStyle?: PraiseStyle;
	/** 돌려까기를 그날 바로 보여준다. "어제"를 "오늘"로 바꾼다 */
	sameDay?: boolean;
}

export type CopyPlan =
	/** 저장된 문구 그대로 */
	| { action: "stored"; copy: CopyResult }
	/** 사전 생성 문구 그대로(AI 호출 없음) */
	| { action: "pregen"; copy: CopyResult }
	/** AI 생성: 한 줄 기록을 쓴 성공자의 재생성, 또는 사전 생성 문구가 없을 때 조회 시점 생성 */
	| { action: "generate"; input: RealtimeCopyInput };

/** 한 줄 기록이 비어 있지 않은지 */
function hasNote(note: string | undefined): note is string {
	return note !== undefined && note.trim().length > 0;
}

function seedOf(req: CopyRequest): { fallbackSeed?: number } {
	return req.fallbackSeed === undefined ? {} : { fallbackSeed: req.fallbackSeed };
}

/** 어떤 문구를 보여줄지 정한다(AI 를 부르지 않음) */
export function planCopy(req: CopyRequest): CopyPlan {
	if (req.stored) return { action: "stored", copy: req.stored };

	if (req.kind === "praise" && hasNote(req.note)) {
		return {
			action: "generate",
			input: {
				...req.context,
				kind: "praise",
				note: req.note.trim(),
				checkedAt: req.checkedAt,
				spare: req.pregen,
				...seedOf(req),
				...(req.praiseStyle ? { style: req.praiseStyle } : {}),
			},
		};
	}

	if (req.pregen) return { action: "pregen", copy: fromPregen(req.kind, req.pregen) };

	return {
		action: "generate",
		input: {
			...req.context,
			kind: req.kind,
			...(req.kind === "praise" ? { checkedAt: req.checkedAt } : {}),
			...seedOf(req),
		},
	};
}

export interface ResolvedCopy {
	copy: CopyResult;
	/** 실제로 부른 AI 호출 수 — 하루 상한 집계에 더한다 */
	aiCalls: number;
	/** true 면 copy 를 그 판정일 문구로 저장한다(공용 문구로 대체된 것도 저장해 다시 생성하지 않는다) */
	shouldSave: boolean;
}

/** 그날 바로 보여주는 돌려까기로 바꾼다. 바꿀 수 없거나, 바꾼 짤 글자가 길어져 상한을 넘으면 공용 문구 */
function toSameDay(req: CopyRequest, copy: CopyResult): CopyResult {
	const swapped = copy.source === "common" ? null : sameDayCopy(copy);
	if (swapped && [swapped.meme?.top, swapped.meme?.bottom].every((line) => isCaptionAllowed(line ?? ""))) return swapped;
	return { kind: "roast", text: pickFallback("roast", req.fallbackSeed, true), source: "common", reason: copy.reason ?? "bad_output" };
}

/** 문구 조회: planCopy 대로 저장된 문구·사전 생성 문구를 쓰거나 AI 를 1번 부른다(실패 시 사전 생성 → 공용 문구). */
export async function resolveCopy(req: CopyRequest, deps: CopyDeps): Promise<ResolvedCopy> {
	const plan = planCopy(req);
	switch (plan.action) {
		case "stored":
			return { copy: plan.copy, aiCalls: 0, shouldSave: false };
		case "pregen":
			return { copy: req.sameDay ? toSameDay(req, plan.copy) : plan.copy, aiCalls: 0, shouldSave: true };
		case "generate": {
			const { copy, aiCalls } = await generateRealtimeCopy(plan.input, deps);
			return { copy: req.sameDay ? toSameDay(req, copy) : copy, aiCalls, shouldSave: true };
		}
	}
}

// ── 로그 ────────────────────────────────────────────────

/** 문구 결과를 로그에 남길 때 쓰는 필드. 문구·목표·한 줄 기록·이름은 넣지 않는다. */
export function copyLogFields(copy: CopyResult, aiCalls: number) {
	return {
		kind: copy.kind,
		source: copy.source,
		reason: copy.reason ?? null,
		style: copy.style ?? null,
		hasMeme: copy.meme !== undefined,
		aiCalls,
	};
}
