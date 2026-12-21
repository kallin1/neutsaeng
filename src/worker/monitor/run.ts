// 감시 cron 실행 1회(10분마다). 지표를 읽어 알림을 판단·전송하고, 한국 09:10 에는 하루 요약을 보낸다.
// 지표(Analytics Engine)를 못 읽어도 D1 으로 볼 수 있는 알림(AI 상한)은 판단하고, 못 읽은 사실을 따로 알린다.

import { judgeDateOf } from "../../shared/day.ts";
import { getAiUsed } from "../ai/store.ts";
import { describeError } from "../alert.ts";
import type { AppEnv } from "../env.ts";
import { WINDOW_MINUTES, WORKER_QUOTA } from "./config.ts";
import {
	type AlertCheck,
	aiCap,
	aiFailures,
	checkFailures,
	frontendErrors,
	httpErrors,
	monitorQuery,
	workerQuota,
} from "./evaluate.ts";
import { deployInfoOf, syncAlerts } from "./notify.ts";
import { aiStats, frontendErrorCount, queryEventGroups, requestStats } from "./queries.ts";
import { isSummaryRun, sendDailySummary } from "./summary.ts";

const HOUR_MS = 3_600_000;

export async function runMonitor(env: AppEnv, now: Date, fetchFn: typeof fetch = fetch): Promise<AlertCheck[]> {
	const checks: AlertCheck[] = [];

	try {
		checks.push(...(await eventChecks(env.ANALYTICS, now)), monitorQuery(null));
	} catch (e) {
		console.error(JSON.stringify({ event: "monitor.query_failed", error: describeError(e) }));
		checks.push(monitorQuery(describeError(e)));
	}

	const cap = Number(env.AI_DAILY_CAP);
	const used = await getAiUsed(env.DB, judgeDateOf(now));
	checks.push(aiCap(used, Number.isFinite(cap) ? cap : 0));

	await syncAlerts(env.DB, env.ALERT_WEBHOOK_URL, checks, now.getTime(), deployInfoOf(env.CF_VERSION_METADATA), fetchFn);

	if (isSummaryRun(now)) await sendDailySummary(env.DB, env.ANALYTICS, env.ALERT_WEBHOOK_URL, now, fetchFn);
	return checks;
}

async function eventChecks(analytics: AnalyticsSQLBinding | undefined, now: Date): Promise<AlertCheck[]> {
	if (!analytics) throw new Error("ANALYTICS 바인딩 없음");
	const quotaStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
	// 한국 18시 = UTC 09시. 이 시각이 지나면 09~18시 구간 사용량을 따로 본다.
	const quotaCheckAt = new Date(quotaStart.getTime() + (WORKER_QUOTA.CHECK_HOUR_KST - 9) * HOUR_MS);
	const afterCheck = now >= quotaCheckAt;

	const [recent, today, by18] = await Promise.all([
		queryEventGroups(analytics, new Date(now.getTime() - WINDOW_MINUTES * 60_000), now),
		queryEventGroups(analytics, quotaStart, now),
		afterCheck ? queryEventGroups(analytics, quotaStart, quotaCheckAt) : Promise.resolve(null),
	]);

	// cron 실행은 우리 이벤트에 안 잡혀 하루치를 비율대로 더한다.
	const cronShare = (until: Date) =>
		Math.round((WORKER_QUOTA.CRON_INVOCATIONS_PER_DAY * (until.getTime() - quotaStart.getTime())) / (24 * HOUR_MS));
	const req = requestStats(recent);
	return [
		checkFailures(req),
		httpErrors(req),
		aiFailures(aiStats(recent)),
		workerQuota({
			usedNow: requestStats(today).total + cronShare(now),
			usedBy18: by18 ? requestStats(by18).total + cronShare(quotaCheckAt) : null,
		}),
		frontendErrors(frontendErrorCount(recent)),
	];
}
