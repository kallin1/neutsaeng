// 사전 생성 실행 1회(한국 09:00~18:00 cron 이 1분마다 부른다).
// D1 쿼리는 실행 1회에 4번(호출 수, 후보, 판정, 저장 batch)으로 무료 한도(실행당 50) 안에 둔다.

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
import { judgeDateOf } from "../../shared/day.ts";
import type { AiServiceDeps } from "./deps.ts";
import { safetyIdentifierOf } from "./safety-id.ts";
import {
	addAiCallsStmt,
	addPregenMetricsStmt,
	getAiUsed,
	getJudgmentsBefore,
	listPregenCandidates,
	savePregenStmt,
} from "./store.ts";

export async function runPregen(deps: AiServiceDeps): Promise<PregenMetrics> {
	const { db, now } = deps;
	const today = judgeDateOf(now);

	const used = await getAiUsed(db, today);
	const limit = pregenBatchLimit({ used, cap: deps.aiCap, enabled: deps.aiEnabled });
	if (limit === 0) return EMPTY_PREGEN_METRICS;

	const rows = await listPregenCandidates(db, today, limit);
	const targets = pickPregenTargets(rows, today, limit);
	if (targets.length === 0) return EMPTY_PREGEN_METRICS;

	const judgments = await getJudgmentsBefore(
		db,
		targets.map((t) => t.userId),
		today,
	);

	// 사람마다 독립적으로 1번씩. 한 명이 실패해도 나머지는 저장한다.
	const results: PregenCopyResult[] = await Promise.all(
		targets.map(async (t) => {
			const safetyIdentifier = await safetyIdentifierOf(deps.safetyKey, t.userId);
			return generatePregenCopies(
				{
					goal: t.goal,
					progress: progressOf(t, today, confirmedProgressOf(judgments.get(t.userId) ?? [], today)),
					// TODO: 베팅 테이블이 생기면 나한테 건 베팅 현황(bets)을 넣는다.
				},
				// 남은 호출 수는 위에서 limit 으로 이미 확인했다.
				{ fetch: deps.fetch, apiKey: deps.apiKey, aiAllowed: true, ...(safetyIdentifier ? { safetyIdentifier } : {}) },
			).catch((): PregenCopyResult => ({ ok: false, reason: "ai_error", aiCalls: 1 }));
		}),
	);

	const metrics = tallyPregen(results);
	const at = now.getTime();
	await db.batch([
		...targets.map((t, i) => {
			const r = results[i]!;
			return savePregenStmt(db, t.userId, today, nextPregenState(t.pregen, r), r.ok ? r : null, at);
		}),
		addAiCallsStmt(db, today, metrics.aiCalls),
		addPregenMetricsStmt(db, today, metrics),
	]);

	return metrics;
}
