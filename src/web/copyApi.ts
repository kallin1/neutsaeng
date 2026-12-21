/**
 * 문구 API 클라이언트.
 * - fetchCopy: 배포용 POST /api/copy(세션 사용자). 로그인 전이거나 실패하면 null — 화면은 예시 문구를 보여준다.
 * - dev*: 로컬 개발 서버에서만. 아직 없는 체크·판정 단계를 개발용 사용자로 대신 채운다.
 *   TODO: /api/check·판정 cron 이 생기면 devCheck·devFailYesterday 를 지운다.
 */
import { addDays, judgeDateOf } from "../shared/day.ts";
import { apiFetch } from "./session.ts";

export interface CopyView {
	kind: "praise" | "roast";
	text: string;
	meme?: { memeId: string; top?: string; bottom?: string };
	/** ai: 방금 생성 / spare: 사전 생성 / common: 공용 문구 */
	source: "ai" | "spare" | "common";
	reason?: string;
	/** 한 줄 기록이 있는 AI 칭찬의 스타일. note: 기록 중심 / meme: 기록 대신 밈 */
	style?: "note" | "meme";
}

export const devToolsEnabled = import.meta.env.DEV;

async function post<T>(path: string, body: unknown): Promise<T | null> {
	try {
		// 액세스 토큰이 만료됐으면 세션을 갱신하고 다시 보낸다.
		const res = await apiFetch(path, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify(body),
		});
		if (!res.ok) return null;
		return (await res.json()) as T;
	} catch {
		return null;
	}
}

/** 오늘 칭찬 */
export async function fetchTodayCopy(): Promise<CopyView | null> {
	const r = await post<{ copy: CopyView | null }>("/api/copy", {});
	return r?.copy ?? null;
}

/** 어제 돌려까기(판정일은 서버가 다시 확인한다) */
export async function fetchYesterdayCopy(): Promise<CopyView | null> {
	const r = await post<{ copy: CopyView | null }>("/api/copy", { judgeDate: addDays(judgeDateOf(new Date()), -1) });
	return r?.copy ?? null;
}

export interface DevResult {
	label: string;
	detail: string;
}

/** (로컬) 오늘 체크 저장 — /api/check 대신 */
export async function devCheck(goal: string, note: string): Promise<boolean> {
	if (!devToolsEnabled) return false;
	return (await post("/api/dev/check", { goal, note })) !== null;
}

/** (로컬) 어제 실패로 확정 — 판정 cron 대신 */
export async function devFailYesterday(goal: string): Promise<boolean> {
	if (!devToolsEnabled) return false;
	return (await post("/api/dev/fail-yesterday", { goal })) !== null;
}

/** (로컬) 사전 생성 1회 실행 */
export async function runDevPregen(goal: string): Promise<DevResult> {
	const r = devToolsEnabled
		? await post<{ metrics: { processed: number; succeeded: number; failed: number; aiCalls: number } }>(
				"/api/dev/pregen",
				{ goal },
			)
		: null;
	if (!r) return { label: "사전 생성 실패", detail: "서버 응답 없음" };
	const m = r.metrics;
	return { label: "사전 생성 실행", detail: `처리 ${m.processed} · 성공 ${m.succeeded} · 실패 ${m.failed} · 호출 ${m.aiCalls}` };
}

/** (로컬) 오늘 칭찬을 정한 스타일로 다시 만든다. 한 줄 기록을 남긴 오늘 체크가 있어야 한다. */
export async function devRegenPraise(style: "note" | "meme"): Promise<CopyView | null> {
	if (!devToolsEnabled) return null;
	const r = await post<{ copy: CopyView | null }>("/api/dev/regen", { style });
	return r?.copy ?? null;
}

/** (로컬) 개발용 사용자 기록 초기화 */
export async function resetDev(): Promise<DevResult> {
	const r = devToolsEnabled ? await post<{ ok: boolean }>("/api/dev/reset", {}) : null;
	return r ? { label: "초기화", detail: "개발용 기록을 지웠어요" } : { label: "초기화 실패", detail: "서버 응답 없음" };
}

const SOURCE_LABEL: Record<CopyView["source"], string> = { ai: "AI 생성", spare: "사전 생성", common: "공용 문구" };
const STYLE_LABEL: Record<NonNullable<CopyView["style"]>, string> = { note: "기록 중심", meme: "밈만" };

/** DEV 패널에 보여줄 출처 설명 */
export function describeCopy(c: CopyView): DevResult {
	return {
		label: `${c.kind === "praise" ? "칭찬" : "돌려까기"} · ${SOURCE_LABEL[c.source]}${c.style ? ` · ${STYLE_LABEL[c.style]}` : ""}`,
		detail: c.reason ? `대체 이유: ${c.reason}` : c.text,
	};
}

/** 짤 자막을 카드 칸 형태로(둘 다 비면 없음) */
export function memeOf(c: CopyView): { top: string; bottom: string } | undefined {
	if (!c.meme || (!c.meme.top && !c.meme.bottom)) return undefined;
	return { top: c.meme.top ?? "", bottom: c.meme.bottom ?? "" };
}
