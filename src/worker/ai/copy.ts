// 문구 조회(/api/copy 가 세션 확인 뒤 부른다). userId 는 반드시 세션 사용자여야 한다.
//   praise: 그 판정일에 체크함 / roast: 그 판정일이 실패로 확정됨(다음 판정일부터)
//   둘 다 아니면(아직 체크 안 했고 판정 전) null.
// AI 를 불러야 하면 하루 상한에서 1회를 미리 뺀다(동시 요청이 함께 상한을 넘지 않게).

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
	getPregenCopyStmt,
	getStoredCopy,
	getStoredCopyStmt,
	parseCopyTextJson,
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

/** opts.praiseStyle: 한 줄 기록이 있는 칭찬의 스타일을 정해 둔다(로컬 개발 도구용). */
export async function getCopy(
	deps: AiServiceDeps,
	userId: string,
	judgeDate: string,
	opts: { praiseStyle?: PraiseStyle } = {},
): Promise<CopyResult | null> {
	const { db, now } = deps;
	const today = judgeDateOf(now);
	if (daysBetween(judgeDate, today) < 0) return null;

	// 1번 왕복으로 필요한 것을 다 읽는다.
	const [stored, goal, check, judgments, pregen, betCounts, betNames] = await db.batch<unknown>([
		getStoredCopyStmt(db, userId, judgeDate),
		db.prepare("SELECT text, start_date, end_date FROM goals WHERE user_id = ?").bind(userId),
		db.prepare("SELECT checked_at, note FROM checks WHERE user_id = ? AND judge_date = ?").bind(userId, judgeDate),
		db.prepare("SELECT judge_date, success FROM judgments WHERE user_id = ? AND judge_date <= ?").bind(userId, judgeDate),
		getPregenCopyStmt(db, userId, judgeDate),
		...betStatusStmts(db, [userId]),
	]);

	const storedRow = first<CopyDbRow>(stored);
	if (storedRow) return toCopyResult(storedRow);

	const goalRow = first<GoalRow>(goal);
	if (!goalRow || judgeDate < goalRow.start_date || judgeDate > goalRow.end_date) return null;

	const checkRow = first<CheckRow>(check);
	const judgmentRows = rows<JudgmentDbRow>(judgments).map((j) => ({ judgeDate: j.judge_date, success: j.success === 1 }));
	const failed = judgmentRows.some((j) => j.judgeDate === judgeDate && !j.success);
	const kind: CopyKind | null = checkRow ? "praise" : failed ? "roast" : null;
	if (!kind) return null;

	const pregenRow = first<PregenRow>(pregen);
	const pregenCopy: CopyText | undefined = parseCopyTextJson(kind === "praise" ? pregenRow?.praise_json : pregenRow?.roast_json);
	const safetyIdentifier = await safetyIdentifierOf(deps.safetyKey, userId);
	const bets = betStatusesOf(betCounts, betNames).get(userId);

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
		},
		pregen: pregenCopy,
		fallbackSeed: fallbackSeed(userId, judgeDate),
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

	// 사전 생성 문구를 그대로 쓰면 AI 를 부르지 않으므로 상한에서 빼지 않는다.
	const generating = planCopy(req).action === "generate";
	const at = now.getTime();
	const reserved = generating && deps.aiEnabled && (await reserveAiCalls(db, today, 1, deps.aiCap)) ? 1 : 0;
	let resolved: Awaited<ReturnType<typeof resolveCopy>>;
	try {
		resolved = await resolveCopy(req, { ...copyDeps, aiAllowed: reserved > 0 });
	} catch (error) {
		// 저장하지 못했으니 미리 뺀 호출 수를 돌려놓는다.
		if (reserved > 0) await addAiCallsStmt(db, today, -reserved).run();
		throw error;
	}
	const { copy, aiCalls, shouldSave } = resolved;

	console.log(JSON.stringify({ event: "copy.resolve", judgeDate, ...copyLogFields(copy, aiCalls) }));
	if (!shouldSave) return copy;

	const writes = [saveCopyStmt(db, userId, judgeDate, copy, at)];
	// 미리 뺀 것보다 적게 불렀으면(입력 검사 탈락 등) 돌려놓는다.
	if (aiCalls !== reserved) writes.push(addAiCallsStmt(db, today, aiCalls - reserved));
	const [saved] = await db.batch(writes);
	// 동시에 들어온 다른 요청이 먼저 저장했으면 그 문구를 돌려준다(같은 날 문구는 하나).
	if (saved && saved.meta.changes === 0) return (await getStoredCopy(db, userId, judgeDate)) ?? copy;
	return copy;
}

function rows<T>(r: D1Result<unknown> | undefined): T[] {
	return (r?.results ?? []) as T[];
}

function first<T>(r: D1Result<unknown> | undefined): T | undefined {
	return rows<T>(r)[0];
}
