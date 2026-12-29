// 사전 생성 실행 1회(한국 09:00~18:00 cron 이 3분마다 부른다).
// D1 쿼리는 실행 1회에 7번(호출 수, 후보, 상한 미리 빼기, 잡기, 판정, 베팅 현황·최근 문구 batch, 저장 batch)으로 무료 한도(실행당 50) 안에 둔다.
// 앞 실행이 3분 안에 안 끝나 겹쳐도 같은 사람을 두 번 부르지 않도록, AI 를 부르기 전에 대상을 잡는다.
// 하루 상한도 AI 를 부르기 전에 고른 인원만큼 미리 빼 두고(조회 시점 생성과 겹쳐도 넘지 않게), 끝나면 안 쓴 만큼 돌려놓는다.
// 미리 빼기·돌려놓기로 D1 쿼리가 1번 늘어 실행 1회에 7번이다.

import {
	confirmedProgressOf,
	EMPTY_PREGEN_METRICS,
	generatePregenCopies,
	nextPregenState,
	pickPregenTargets,
	pregenBatchLimit,
	progressOf,
	tallyPregen,
	type PregenCopyResult,
	type PregenMetrics,
} from "../../copy/index.ts";
import { isBetOpen } from "../../shared/bet.ts";
import { judgeDateOf } from "../../shared/day.ts";
import { aiCallObserver, type AiServiceDeps } from "./deps.ts";
import { safetyIdentifierOf } from "./safety-id.ts";
import {
	addAiCallsStmt,
	betStatusesOf,
	betStatusStmts,
	claimPregenTargets,
	addPregenMetricsStmt,
	getAiUsed,
	getJudgmentsBefore,
	listPregenCandidates,
	recentCopiesOf,
	recentCopiesStmt,
	reserveAiCalls,
	savePregenStmt,
} from "./store.ts";

/**
 * 잡은 표시가 이 시간보다 오래되면 앞 실행이 죽은 것으로 보고 다시 잡는다.
 * AI 호출 하나가 최대 20초(PREGEN_TIMEOUT_MS)이고 대상은 동시에 부르므로 실행 1회는 이보다 훨씬 짧다.
 */
export const PREGEN_CLAIM_TTL_MS = 3 * 60_000;

export async function runPregen(deps: AiServiceDeps): Promise<PregenMetrics> {
	const { db, now } = deps;
	const today = judgeDateOf(now);

	const used = await getAiUsed(db, today);
	const limit = pregenBatchLimit({ used, cap: deps.aiCap, enabled: deps.aiEnabled });
	if (limit === 0) return EMPTY_PREGEN_METRICS;

	const at = now.getTime();
	const claimStaleBefore = at - PREGEN_CLAIM_TTL_MS;
	const rows = await listPregenCandidates(db, today, limit, claimStaleBefore);
	const picked = pickPregenTargets(rows, today, limit);
	if (picked.length === 0) return EMPTY_PREGEN_METRICS;
	// 위에서 읽은 뒤 다른 요청이 상한을 써 버렸으면 이번 실행은 건너뛴다(다음 실행이 다시 본다).
	const reserved = picked.length;
	if (!(await reserveAiCalls(db, today, reserved, deps.aiCap))) return EMPTY_PREGEN_METRICS;

	const claimed = await claimPregenTargets(
		db,
		today,
		picked.map((t) => t.userId),
		at,
		claimStaleBefore,
	);
	const targets = picked.filter((t) => claimed.has(t.userId));
	if (targets.length === 0) {
		await addAiCallsStmt(db, today, -reserved).run();
		return EMPTY_PREGEN_METRICS;
	}

	const targetIds = targets.map((t) => t.userId);
	const judgments = await getJudgmentsBefore(db, targetIds, today);
	const [betCounts, betNames, recentRows] = await db.batch([
		...betStatusStmts(db, targetIds),
		recentCopiesStmt(db, targetIds, today),
	]);
	const recentCopies = recentCopiesOf(recentRows);
	const bets = betStatusesOf(betCounts, betNames);

	// 사람마다 독립적으로 1번씩. 한 명이 실패해도 나머지는 저장한다.
	const results: PregenCopyResult[] = await Promise.all(
		targets.map(async (t) => {
			const safetyIdentifier = await safetyIdentifierOf(deps.safetyKey, t.userId);
			const results = Object.fromEntries((judgments.get(t.userId) ?? []).map((j) => [j.judgeDate, j.success ? ("success" as const) : ("fail" as const)]));
			// 받는 중인 베팅은 문구를 보여 줄 때까지 바뀔 수 있어, 결과가 정해져 닫힌 사람만 넣는다.
			const betOpen = isBetOpen({ today, startDate: t.startDate, endDate: t.endDate, results, todayDone: false, todayFailed: false });
			const betStatus = betOpen ? undefined : bets.get(t.userId);
			const recent = recentCopies.get(t.userId);
			return generatePregenCopies(
				{
					goal: t.goal,
					progress: progressOf(t, today, confirmedProgressOf(judgments.get(t.userId) ?? [], today)),
					...(betStatus ? { bets: betStatus } : {}),
					...(recent ? { recent } : {}),
				},
				// 하루 상한은 위에서 미리 뺐다.
				{
					fetch: deps.fetch,
					apiKey: deps.apiKey,
					aiAllowed: true,
					...(safetyIdentifier ? { safetyIdentifier } : {}),
					...aiCallObserver(deps, "pregen"),
				},
			).catch((): PregenCopyResult => ({ ok: false, reason: "ai_error", aiCalls: 1 }));
		}),
	);

	const metrics = tallyPregen(results);
	await db.batch([
		...targets.map((t, i) => {
			const r = results[i]!;
			return savePregenStmt(db, t.userId, today, t.goal, nextPregenState(t.pregen, r), r.ok ? r : null, at);
		}),
		// 미리 뺀 것 중 안 부른 만큼(잡지 못한 사람, 입력 검사 탈락) 돌려놓는다.
		addAiCallsStmt(db, today, metrics.aiCalls - reserved),
		addPregenMetricsStmt(db, today, metrics),
	]);

	return metrics;
}
