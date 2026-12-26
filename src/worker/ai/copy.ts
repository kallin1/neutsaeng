// 문구 조회(/api/copy 가 세션 확인 뒤 부른다). userId 는 반드시 세션 사용자여야 한다.
//   praise: 그 판정일에 체크함 / roast: 그 판정일이 실패로 확정됨(다음 판정일부터) 또는 본인이 그날을 실패로 남김(그날 바로)
//   둘 다 아니면(아직 체크 안 했고 판정 전) null.
// AI 를 불러야 하면 먼저 그 사람의 그날 문구를 잡고(동시 요청이 두 번 부르지 않게) 하루 상한에서 1회를 미리 뺀다.

import {
	confirmedProgressOf,
	copyLogFields,
	fallbackSeed,
	planCopy,
	progressOf,
	resolveCopy,
	type CopyDeps,
	type CopyKind,
	type CopyRequest,
	type CopyResult,
	type CopyText,
	type PraiseStyle,
} from "../../copy/index.ts";
import { daysBetween, judgeDateOf } from "../../shared/day.ts";
import { aiCallObserver, type AiServiceDeps } from "./deps.ts";
import { safetyIdentifierOf } from "./safety-id.ts";
import {
	addAiCallsStmt,
	betStatusesOf,
	betStatusStmts,
	claimCopy,
	getPregenCopyStmt,
	getStoredCopy,
	getStoredCopyStmt,
	parseCopyTextJson,
	recentCopiesOf,
	recentCopiesStmt,
	releaseCopyClaimStmt,
	reserveAiCalls,
	saveCopyStmt,
	toCopyResult,
	type CopyDbRow,
} from "./store.ts";

interface GoalRow {
	text: string;
	start_date: string;
	end_date: string;
}
interface CheckRow {
	checked_at: number;
	note: string | null;
}
interface JudgmentDbRow {
	judge_date: string;
	success: number;
}
interface PregenRow {
	praise_json: string | null;
	roast_json: string | null;
}

/**
 * 문구를 잡은 표시가 이 시간보다 오래되면 그 요청이 죽은 것으로 보고 다시 잡는다.
 * 실시간 생성은 5초에 끊기므로(REALTIME_TIMEOUT_MS) 정상 요청은 이보다 훨씬 짧다.
 */
export const COPY_CLAIM_TTL_MS = 30_000;
/** 다른 요청이 만드는 중이면 저장될 때까지 이 간격으로 이 횟수만큼 다시 읽는다(최대 6초). */
export const COPY_WAIT_INTERVAL_MS = 500;
export const COPY_WAIT_TRIES = 12;

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * opts.praiseStyle: 한 줄 기록이 있는 칭찬의 스타일을 정해 둔다(로컬 개발 도구용).
 * opts.settle: 화면이 더 기다리지 않는다(COPY_WAIT_MS 초과). 저장된 문구가 없으면 AI 없이 지금 정해 저장하고 그 문구를 준다.
 *   만들던 요청이 나중에 끝나도 먼저 저장된 이 문구가 남아, 화면에 보인 문구와 다시 열었을 때 문구가 같다.
 */
export async function getCopy(
	deps: AiServiceDeps,
	userId: string,
	judgeDate: string,
	opts: { praiseStyle?: PraiseStyle; settle?: boolean } = {},
): Promise<CopyResult | null> {
	const { db, now } = deps;
	const today = judgeDateOf(now);
	if (daysBetween(judgeDate, today) < 0) return null;

	// 1번 왕복으로 필요한 것을 다 읽는다.
	const [stored, goal, check, judgments, pregen, betCounts, betNames, recentRows, dayFail] = await db.batch<unknown>([
		getStoredCopyStmt(db, userId, judgeDate),
		db.prepare("SELECT text, start_date, end_date FROM goals WHERE user_id = ?").bind(userId),
		db.prepare("SELECT checked_at, note FROM checks WHERE user_id = ? AND judge_date = ?").bind(userId, judgeDate),
		db.prepare("SELECT judge_date, success FROM judgments WHERE user_id = ? AND judge_date <= ?").bind(userId, judgeDate),
		getPregenCopyStmt(db, userId, judgeDate),
		...betStatusStmts(db, [userId]),
		recentCopiesStmt(db, [userId], judgeDate),
		db.prepare("SELECT 1 FROM day_fails WHERE user_id = ? AND judge_date = ?").bind(userId, judgeDate),
	]);

	const storedRow = first<CopyDbRow>(stored);
	if (storedRow) return toCopyResult(storedRow);

	const goalRow = first<GoalRow>(goal);
	if (!goalRow || judgeDate < goalRow.start_date || judgeDate > goalRow.end_date) return null;

	const checkRow = first<CheckRow>(check);
	// 목표를 고치면 그날부터 다시 세므로 시작일 앞 판정은 뺀다.
	const judgmentRows = rows<JudgmentDbRow>(judgments).filter((j) => j.judge_date >= goalRow.start_date).map((j) => ({ judgeDate: j.judge_date, success: j.success === 1 }));
	const failed = rows(dayFail).length > 0 || judgmentRows.some((j) => j.judgeDate === judgeDate && !j.success);
	const kind: CopyKind | null = checkRow ? "praise" : failed ? "roast" : null;
	if (!kind) return null;

	const pregenRow = first<PregenRow>(pregen);
	const pregenCopy: CopyText | undefined = parseCopyTextJson(kind === "praise" ? pregenRow?.praise_json : pregenRow?.roast_json);
	const safetyIdentifier = await safetyIdentifierOf(deps.safetyKey, userId);
	const bets = betStatusesOf(betCounts, betNames).get(userId);
	const recent = recentCopiesOf(recentRows).get(userId);

	const req: CopyRequest = {
		kind,
		context: {
			goal: goalRow.text,
			progress: progressOf(
				{ startDate: goalRow.start_date, endDate: goalRow.end_date },
				judgeDate,
				confirmedProgressOf(judgmentRows, judgeDate),
			),
			...(bets ? { bets } : {}),
			...(recent ? { recent } : {}),
		},
		pregen: pregenCopy,
		fallbackSeed: fallbackSeed(userId, judgeDate),
		sameDay: kind === "roast" && judgeDate === today,
		...(opts.praiseStyle ? { praiseStyle: opts.praiseStyle } : {}),
		...(checkRow ? { note: checkRow.note ?? undefined, checkedAt: checkRow.checked_at } : {}),
	};
	const copyDeps: Omit<CopyDeps, "aiAllowed"> = {
		fetch: deps.fetch,
		apiKey: deps.apiKey,
		...(safetyIdentifier ? { safetyIdentifier } : {}),
		// 한 줄 기록을 쓴 성공자면 실시간 재생성, 아니면 사전 생성 문구가 없어 조회 시점에 만드는 것.
		...aiCallObserver(deps, checkRow?.note?.trim() ? "realtime" : "view"),
	};

	if (opts.settle) return settleCopy(deps, userId, judgeDate, req, copyDeps, "settle");

	// 사전 생성 문구를 그대로 쓰거나 AI 키가 없으면 AI 를 부르지 않으므로 잡지 않는다(동시에 저장해도 먼저 저장된 문구 하나만 남는다).
	const generating = deps.aiEnabled && planCopy(req).action === "generate";
	const at = now.getTime();
	if (generating && !(await claimCopy(db, userId, judgeDate, at, at - COPY_CLAIM_TTL_MS))) {
		return waitForOtherCopy(deps, userId, judgeDate, req, copyDeps);
	}

	const reserved = generating && (await reserveAiCalls(db, today, 1, deps.aiCap)) ? 1 : 0;
	let resolved: Awaited<ReturnType<typeof resolveCopy>>;
	try {
		resolved = await resolveCopy(req, { ...copyDeps, aiAllowed: reserved > 0 });
	} catch (error) {
		// 저장하지 못했으니 잡은 표시와 미리 뺀 호출 수를 돌려놓는다.
		const undo = [releaseCopyClaimStmt(db, userId, judgeDate)];
		if (reserved > 0) undo.push(addAiCallsStmt(db, today, -reserved));
		if (generating) await db.batch(undo);
		throw error;
	}
	const { copy, aiCalls, shouldSave } = resolved;

	console.log(JSON.stringify({ event: "copy.resolve", judgeDate, ...copyLogFields(copy, aiCalls) }));
	if (!shouldSave) return copy;

	const writes = [saveCopyStmt(db, userId, judgeDate, copy, at)];
	if (generating) writes.push(releaseCopyClaimStmt(db, userId, judgeDate));
	// 미리 뺀 것보다 적게 불렀으면(입력 검사 탈락 등) 돌려놓는다.
	if (aiCalls !== reserved) writes.push(addAiCallsStmt(db, today, aiCalls - reserved));
	const [saved] = await db.batch(writes);
	// 잡은 표시가 오래돼 다른 요청이 먼저 저장했으면 그 문구를 돌려준다(같은 날 문구는 하나).
	if (saved && saved.meta.changes === 0) return (await getStoredCopy(db, userId, judgeDate)) ?? copy;
	return copy;
}

/**
 * 다른 요청이 같은 문구를 만드는 중이면 저장될 때까지 기다려 그 문구를 돌려준다.
 * 끝내 저장되지 않으면 AI 없이 사전 생성·공용 문구로 정해 저장한다(보여 준 문구를 바꾸지 않으려고. 잡은 요청의 결과는 버려진다).
 */
async function waitForOtherCopy(
	deps: AiServiceDeps,
	userId: string,
	judgeDate: string,
	req: CopyRequest,
	copyDeps: Omit<CopyDeps, "aiAllowed">,
): Promise<CopyResult> {
	const sleep = deps.sleep ?? defaultSleep;
	for (let i = 0; i < COPY_WAIT_TRIES; i++) {
		await sleep(COPY_WAIT_INTERVAL_MS);
		const stored = await getStoredCopy(deps.db, userId, judgeDate);
		if (stored) {
			console.log(JSON.stringify({ event: "copy.wait", judgeDate, found: true, tries: i + 1 }));
			return stored;
		}
	}
	console.log(JSON.stringify({ event: "copy.wait", judgeDate, found: false, tries: COPY_WAIT_TRIES }));
	return settleCopy(deps, userId, judgeDate, req, copyDeps, "wait");
}

/** AI 없이(사전 생성 → 공용 문구) 정해 저장한다. 이미 다른 요청이 저장했으면 그 문구를 준다(같은 날 문구는 하나) */
async function settleCopy(
	deps: AiServiceDeps,
	userId: string,
	judgeDate: string,
	req: CopyRequest,
	copyDeps: Omit<CopyDeps, "aiAllowed">,
	why: "settle" | "wait",
): Promise<CopyResult> {
	const { copy } = await resolveCopy(req, { ...copyDeps, aiAllowed: false });
	const saved = await saveCopyStmt(deps.db, userId, judgeDate, copy, deps.now.getTime()).run();
	const result = saved.meta.changes === 0 ? ((await getStoredCopy(deps.db, userId, judgeDate)) ?? copy) : copy;
	console.log(JSON.stringify({ event: "copy.settle", judgeDate, why, stored: saved.meta.changes === 0, source: result.source }));
	return result;
}

function rows<T>(r: D1Result<unknown> | undefined): T[] {
	return (r?.results ?? []) as T[];
}

function first<T>(r: D1Result<unknown> | undefined): T | undefined {
	return rows<T>(r)[0];
}
