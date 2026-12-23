// 하루 요약(한국 09:10). 판정(04:05)과 Worker 한도 초기화(09:00)가 끝나 하루가 닫힌 시점이다.
// 운영 일지·재예측(설계 문서 13·15절)의 재료. 숫자만 보내고 사용자 정보는 넣지 않는다.

import { addDays, daysLeft, judgeDateOf } from "../../shared/day.ts";
import { isWebhookUrl, postDiscord } from "../alert.ts";
import { describeError } from "../alert.ts";
import { REFORECAST, WORKER_QUOTA } from "./config.ts";
import { d1Ratio } from "./evaluate.ts";
import { aiStats, frontendErrorCount, queryEventGroups, requestStats, shareCounts, type EventGroup } from "./queries.ts";
import { type DayParticipants, reforecast, type Reforecast } from "./reforecast.ts";
import { type D1Usage, d1Enabled, fetchD1Usage, fetchOpenAiCost, openaiEnabled, type UsageConfig } from "./usage.ts";

const DAY_MS = 86_400_000;
/** 지금까지 쓴 AI 비용을 더할 기간. 시즌(약 10일)보다 넉넉히. AE 보관은 3개월. */
const SPENT_LOOKBACK_DAYS = 30;
const HISTORY_DAYS = 7;

export interface SummaryData {
	/** 요약 대상 판정일(어제) */
	judgeDate: string;
	/** 이벤트 구간: 직전 한도 하루(한국 09:00~09:00) */
	events: readonly EventGroup[];
	history: DayParticipants[];
	successes: number;
	checks: number;
	goalsTotal: number;
	goalsNew: number;
	aiCallsCounted: number;
	pregen: Record<string, number> | null;
	copiesBySource: Record<string, number>;
	aiSpentUsd: number;
	daysLeft: number;
	/** 어제 한도 하루 D1 사용량. 꺼짐 = "off", 조회 실패 = 오류 문구 */
	d1: D1Usage | "off" | { error: string };
	/** 이번 달 OpenAI 실제 비용(USD). 꺼짐 = "off", 조회 실패 = 오류 문구 */
	openaiMonthUsd: number | "off" | { error: string };
}

/** 외부 조회 하나가 실패해도 요약은 보낸다. */
async function optional<T>(enabled: boolean, get: () => Promise<T>): Promise<T | "off" | { error: string }> {
	if (!enabled) return "off";
	try {
		return await get();
	} catch (e) {
		return { error: describeError(e) };
	}
}

/** UTC 0시 10분 실행(한국 09:10)일 때만 요약을 보낸다. */
export function isSummaryRun(now: Date): boolean {
	return now.getUTCHours() === 0 && now.getUTCMinutes() >= 10 && now.getUTCMinutes() < 20;
}

export async function collectSummary(
	db: D1Database,
	analytics: AnalyticsSQLBinding,
	now: Date,
	usage: UsageConfig = {},
	fetchFn: typeof fetch = fetch,
): Promise<SummaryData> {
	const judgeDate = addDays(judgeDateOf(now), -1);
	const quotaDayEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
	const quotaDayStart = new Date(quotaDayEnd.getTime() - DAY_MS);

	// 1일 09:10 이면 지난달 전체를 본다(어제가 속한 달).
	const month = new Date(Date.UTC(quotaDayStart.getUTCFullYear(), quotaDayStart.getUTCMonth(), 1));
	const [events, spentGroups, d1, openaiMonthUsd] = await Promise.all([
		queryEventGroups(analytics, quotaDayStart, quotaDayEnd),
		queryEventGroups(analytics, new Date(now.getTime() - SPENT_LOOKBACK_DAYS * DAY_MS), now),
		optional(d1Enabled(usage), () => fetchD1Usage(usage, quotaDayStart, quotaDayEnd, fetchFn)),
		optional(openaiEnabled(usage), () => fetchOpenAiCost(usage, month, quotaDayEnd, fetchFn)),
	]);

	// 하루 1번이라 표를 훑어도 된다(참여자 1만 명 × 10일 ≈ 10만 행).
	const [history, day, goals, aiUsage, pregen, copies] = await db.batch<Record<string, unknown>>([
		db
			.prepare("SELECT judge_date, COUNT(*) AS n FROM judgments WHERE judge_date >= ? AND judge_date <= ? GROUP BY judge_date ORDER BY judge_date")
			.bind(addDays(judgeDate, -(HISTORY_DAYS - 1)), judgeDate),
		db
			.prepare(
				"SELECT (SELECT COUNT(*) FROM judgments WHERE judge_date = ?1 AND success = 1) AS successes, (SELECT COUNT(*) FROM checks WHERE judge_date = ?1) AS checks",
			)
			.bind(judgeDate),
		db
			.prepare("SELECT COUNT(*) AS total, COALESCE(SUM(created_at >= ?1 AND created_at < ?2), 0) AS new FROM goals")
			.bind(quotaDayStart.getTime(), quotaDayEnd.getTime()),
		db.prepare("SELECT calls FROM ai_usage WHERE judge_date = ?").bind(judgeDate),
		db.prepare("SELECT * FROM pregen_metrics WHERE judge_date = ?").bind(judgeDate),
		db.prepare("SELECT source, COUNT(*) AS n FROM copies WHERE judge_date = ? GROUP BY source").bind(judgeDate),
	]);

	const dayRow = day?.results[0] ?? {};
	const goalRow = goals?.results[0] ?? {};
	const pregenRow = pregen?.results[0];
	return {
		judgeDate,
		events,
		history: (history?.results ?? []).map((r) => ({ judgeDate: String(r.judge_date), participants: Number(r.n) })),
		successes: Number(dayRow.successes ?? 0),
		checks: Number(dayRow.checks ?? 0),
		goalsTotal: Number(goalRow.total ?? 0),
		goalsNew: Number(goalRow.new ?? 0),
		aiCallsCounted: Number(aiUsage?.results[0]?.calls ?? 0),
		pregen: pregenRow ? numbersOf(pregenRow, ["judge_date"]) : null,
		copiesBySource: Object.fromEntries((copies?.results ?? []).map((r) => [String(r.source), Number(r.n)])),
		aiSpentUsd: aiStats(spentGroups).costUsd,
		daysLeft: daysLeft(now),
		d1,
		openaiMonthUsd,
	};
}

function numbersOf(row: Record<string, unknown>, skip: string[]): Record<string, number> {
	return Object.fromEntries(Object.entries(row).filter(([k]) => !skip.includes(k)).map(([k, v]) => [k, Number(v)]));
}

/** 요약 문장(순수 함수). 디스코드 embed 필드로 나눈다. */
export function summaryPayload(d: SummaryData) {
	const req = requestStats(d.events);
	const ai = aiStats(d.events);
	const fe = frontendErrorCount(d.events);
	const share = shareCounts(d.events);
	const participants = d.history.find((h) => h.judgeDate === d.judgeDate)?.participants ?? 0;
	const shownAi = d.copiesBySource.ai ?? 0;
	const rf: Reforecast | null =
		d.daysLeft > 0
			? reforecast({ history: d.history, daysLeft: d.daysLeft, aiCostYesterday: ai.costUsd, aiSpentUsd: d.aiSpentUsd })
			: null;

	const workerUsed = req.total + WORKER_QUOTA.CRON_INVOCATIONS_PER_DAY;
	const usd = (x: number) => `$${x.toFixed(x < 1 ? 4 : 2)}`;
	const list = (o: Record<string, number>) =>
		Object.entries(o)
			.map(([k, n]) => `${k} ${n}`)
			.join(", ") || "없음";

	const fields = [
		{
			name: "참여",
			value: [
				`하루 참여자 ${participants}명 · 성공 ${d.successes}명 · 체크 ${d.checks}건`,
				`누적 등록 ${d.goalsTotal}명 (어제 신규 ${d.goalsNew}명)`,
				`최근: ${d.history.map((h) => `${h.judgeDate.slice(5)} ${h.participants}`).join(" → ") || "없음"}`,
			].join("\n"),
		},
		{
			name: "요청 (한국 09시~09시)",
			value: [
				`Worker 요청 ${req.total.toLocaleString("en-US")}건 + cron ${WORKER_QUOTA.CRON_INVOCATIONS_PER_DAY} = 한도의 ${((workerUsed / WORKER_QUOTA.DAILY_LIMIT) * 100).toFixed(1)}%`,
				`5xx ${req.errors5xx}건${req.errorsByRoute.length ? ` (${req.errorsByRoute.slice(0, 3).map((r) => `${r.route} ${r.n}`).join(", ")})` : ""} · 체크 5xx ${req.check5xx}건`,
				`프론트 오류 ${fe}건`,
				d1Line(d.d1),
			].join("\n"),
		},
		{
			name: "AI",
			value: [
				`호출 ${ai.calls}회 (판정일 집계 ${d.aiCallsCounted}회) · 비용 ${usd(ai.costUsd)}`,
				`용도별: ${list(ai.byPurpose)}`,
				`결과별: ${list(ai.byOutcome)}`,
				`실시간 평균 ${ai.realtimeAvgMs === null ? "-" : `${Math.round(ai.realtimeAvgMs)}ms`}`,
				`보여준 문구: ${list(d.copiesBySource)} · AI 문구 1건당 ${shownAi > 0 ? usd(ai.costUsd / shownAi) : "-"}`,
				`사전 생성: ${d.pregen ? list(d.pregen) : "없음"}`,
				`지금까지 AI 비용 ${usd(d.aiSpentUsd)} (토큰으로 계산한 추정)`,
				openaiLine(d.openaiMonthUsd),
			].join("\n"),
		},
		{
			name: "공유",
			value: `${list(share)} (공유 증폭 K 는 링크 생성·가입 연결 기록이 생기면 계산)`,
		},
		{
			name: "재예측",
			value: rf
				? [
						`시나리오 ${rf.scenario} · 하루 증가 ${rf.dailyGrowth === null ? "-" : `×${rf.dailyGrowth.toFixed(2)}`} · 남은 ${d.daysLeft}일 최대 ${rf.peakParticipants.toLocaleString("en-US")}명`,
						`1인당 AI ${rf.aiCostPerParticipant === null ? "-" : usd(rf.aiCostPerParticipant)} · AI 예상 총비용 ${usd(rf.aiProjectedTotalUsd)}`,
						rf.decisions.length ? `**결정 필요**\n${rf.decisions.map((x) => `• ${x}`).join("\n")}` : "결정 필요 없음",
					].join("\n")
				: "시즌 종료",
		},
	];

	return {
		allowed_mentions: { parse: [] },
		embeds: [
			{
				title: `📋 하루 요약 · ${d.judgeDate}`,
				color: rf?.decisions.length ? 0xf76b15 : 0x3e63dd,
				fields: fields.map((f) => ({ ...f, value: f.value.slice(0, 1_000) })),
				footer: { text: "운영 일지에 옮기고, 결정은 '결정'으로 남긴다" },
			},
		],
	};
}

function d1Line(d1: SummaryData["d1"]): string {
	if (d1 === "off") return "D1 읽기·쓰기 사용률은 대시보드에서 확인 (자동 조회 꺼짐)";
	if ("error" in d1) return `D1 사용량 조회 실패: ${d1.error}`;
	const n = (x: number) => x.toLocaleString("en-US");
	return `D1 읽기 ${n(d1.rowsRead)}행 · 쓰기 ${n(d1.rowsWritten)}행 = 한도의 ${(d1Ratio(d1) * 100).toFixed(1)}%`;
}

function openaiLine(v: SummaryData["openaiMonthUsd"]): string {
	if (v === "off") return "OpenAI 실제 비용은 대시보드에서 확인 (자동 조회 꺼짐)";
	if (typeof v === "object") return `OpenAI 실제 비용 조회 실패: ${v.error}`;
	return `OpenAI 이번 달 실제 비용 $${v.toFixed(2)} / 예산 $${REFORECAST.AI_BUDGET_USD}`;
}

export async function sendDailySummary(
	db: D1Database,
	analytics: AnalyticsSQLBinding,
	webhookUrl: string | undefined,
	now: Date,
	fetchFn: typeof fetch = fetch,
	usage: UsageConfig = {},
): Promise<boolean> {
	const data = await collectSummary(db, analytics, now, usage, fetchFn);
	const payload = summaryPayload(data);
	console.log(JSON.stringify({ event: "monitor.summary", judgeDate: data.judgeDate }));
	if (!isWebhookUrl(webhookUrl)) return false;
	const sent = await postDiscord(webhookUrl, payload, "monitor.summary", fetchFn);
	// 요약이 안 가면 사람이 감시 이상을 알아챌 수 있게(설계 문서 6.1) 실패로 던진다 → cron 실패 알림.
	if (!sent) throw new Error("하루 요약을 보내지 못함");
	return true;
}
