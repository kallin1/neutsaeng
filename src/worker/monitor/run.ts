// 감시 cron 실행 1회(10분마다). 지표를 읽어 알림을 판단·전송하고, 한국 09:10 에는 하루 요약을 보낸다.
// 지표(Analytics Engine)를 못 읽어도 D1 으로 볼 수 있는 알림(AI 상한)은 판단하고, 못 읽은 사실을 따로 알린다.
// 매시 첫 실행에서는 외부 사용량(D1 한도·OpenAI 예산)도 본다. 키가 없으면 건너뛴다.

import { judgeDateOf } from "../../shared/day.ts";
import { getAiUsed } from "../ai/store.ts";
import { describeError } from "../alert.ts";
import type { AppEnv } from "../env.ts";
import { USAGE_CHECK_MINUTE_LT, WINDOW_MINUTES, WORKER_QUOTA } from "./config.ts";
import {
	type AlertCheck,
	aiCap,
	aiFailures,
	checkFailures,
	d1Quota,
	frontendErrors,
	httpErrors,
	monitorQuery,
	openAiBudget,
	usageQuery,
	workerQuota,
} from "./evaluate.ts";
import { deployInfoOf, syncAlerts } from "./notify.ts";
import { aiStats, frontendErrorCount, queryEventGroups, requestStats } from "./queries.ts";
import { isSummaryRun, sendDailySummary } from "./summary.ts";
import { d1Enabled, fetchD1Usage, fetchOpenAiCost, openaiEnabled, ThrottledError, type UsageConfig, usageConfigOf } from "./usage.ts";

const HOUR_MS = 3_600_000;

export async function runMonitor(env: AppEnv, now: Date, fetchFn: typeof fetch = fetch): Promise<AlertCheck[]> {
	const checks: AlertCheck[] = [];
	const usage = usageConfigOf(env);

	try {
		checks.push(...(await eventChecks(env.ANALYTICS, now, d1Enabled(usage))), monitorQuery(null));
	} catch (e) {
		console.error(JSON.stringify({ event: "monitor.query_failed", error: describeError(e) }));
		checks.push(monitorQuery(describeError(e)));
	}

	const cap = Number(env.AI_DAILY_CAP);
	const used = await getAiUsed(env.DB, judgeDateOf(now));
	checks.push(aiCap(used, Number.isFinite(cap) ? cap : 0));

	if (now.getUTCMinutes() < USAGE_CHECK_MINUTE_LT) checks.push(...(await usageChecks(usage, now, fetchFn)));

	await syncAlerts(env.DB, env.ALERT_WEBHOOK_URL, checks, now.getTime(), deployInfoOf(env.CF_VERSION_METADATA), fetchFn);

	if (isSummaryRun(now)) await sendDailySummary(env.DB, env.ANALYTICS, env.ALERT_WEBHOOK_URL, now, fetchFn, usage);
	return checks;
}

/** 무료 한도 하루(UTC 0시 = 한국 09시 시작)와 18시 판단 시각. Worker·D1 한도가 같은 경계를 쓴다. */
function quotaDay(now: Date) {
	const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
	// 한국 18시 = UTC 09시. 이 시각이 지나면 09~18시 구간 사용량을 따로 본다.
	const checkAt = new Date(start.getTime() + (WORKER_QUOTA.CHECK_HOUR_KST - 9) * HOUR_MS);
	return { start, checkAt, afterCheck: now >= checkAt };
}

async function eventChecks(analytics: AnalyticsSQLBinding | undefined, now: Date, d1Auto: boolean): Promise<AlertCheck[]> {
	if (!analytics) throw new Error("ANALYTICS 바인딩 없음");
	const { start: quotaStart, checkAt: quotaCheckAt, afterCheck } = quotaDay(now);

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
		}, d1Auto),
		frontendErrors(frontendErrorCount(recent)),
	];
}

/**
 * 알림 8·9. 키가 없는 쪽은 판단하지 않는다(알림도 보내지 않음). 실패는 모아서 usage_query 로 알린다.
 * 상대의 요청 수 제한(429, 다시 불러도 같음)은 그 시간만 건너뛰고 알리지 않는다. 키·권한 문제가 아니고, 계속되면 하루 요약에 실패로 나온다.
 */
async function usageChecks(c: UsageConfig, now: Date, fetchFn: typeof fetch): Promise<AlertCheck[]> {
	if (!d1Enabled(c) && !openaiEnabled(c)) return [];
	const checks: AlertCheck[] = [];
	const errors: string[] = [];

	if (d1Enabled(c)) {
		const { start, checkAt, afterCheck } = quotaDay(now);
		try {
			const [usedNow, usedBy18] = await Promise.all([
				fetchD1Usage(c, start, now, fetchFn),
				afterCheck ? fetchD1Usage(c, start, checkAt, fetchFn) : Promise.resolve(null),
			]);
			checks.push(d1Quota({ usedNow, usedBy18 }));
		} catch (e) {
			if (e instanceof ThrottledError) logThrottled("d1");
			else errors.push(`D1: ${describeError(e)}`);
		}
	}

	if (openaiEnabled(c)) {
		try {
			const spent = await fetchOpenAiCost(c, monthStart(now), now, fetchFn);
			checks.push(openAiBudget(spent, Boolean(c.openaiProjectId)));
		} catch (e) {
			if (e instanceof ThrottledError) logThrottled("openai");
			else errors.push(`OpenAI: ${describeError(e)}`);
		}
	}

	for (const error of errors) console.error(JSON.stringify({ event: "monitor.usage_query_failed", error }));
	checks.push(usageQuery(errors));
	return checks;
}

function logThrottled(source: "d1" | "openai"): void {
	console.log(JSON.stringify({ event: "monitor.usage_query_throttled", source }));
}

/** OpenAI 프로젝트 예산은 달 단위(UTC)다. */
export function monthStart(now: Date): Date {
	return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}
