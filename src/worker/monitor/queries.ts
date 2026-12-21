// 감시 cron 이 Analytics Engine 이벤트(metrics.ts)를 ANALYTICS 바인딩(SQL)으로 읽는다.
// SQL 은 Cloudflare Analytics SQL 의 지원 범위만 쓴다: COUNT()·SUM()·GROUP BY, 시각은 ISO 문자열 매개변수.
// AE 데이터셋은 COUNT·SUM 에 샘플 가중치가 자동으로 붙으므로 _sample_interval 을 직접 곱하지 않는다.
// CASE 가 지원 목록에 없어서 상태 묶음(2xx/5xx)은 이벤트 칸(blob3)에 따로 넣어 GROUP BY 로 나눈다.

import type { EventType } from "../metrics.ts";

export const EVENTS_DATASET = "neutsaeng_events";

/** 같은 (종류, blob1~3) 묶음의 합계 */
export interface EventGroup {
	type: EventType;
	/** metrics.ts 칸 배치 참고: req=경로, ai=용도, fe=화면, share=동작 */
	a: string;
	/** req=메서드, ai=결과, fe=오류 이름 */
	b: string;
	/** req=상태 묶음, ai=모델, fe=위치 */
	c: string;
	n: number;
	/** double1 합(소요 ms) */
	ms: number;
	/** double5 합(AI 비용 USD) */
	cost: number;
}

const GROUP_QUERY = `SELECT index1 AS type, blob1 AS a, blob2 AS b, blob3 AS c,
       COUNT() AS n, SUM(double1) AS ms, SUM(double5) AS cost
FROM events.analyticsEngine.${EVENTS_DATASET}
WHERE timestamp >= $since AND timestamp < $until
GROUP BY type, a, b, c`;

/** [since, until) 구간의 이벤트 묶음. 실패하면 throw — 감시는 "못 쟀다"를 따로 알린다. */
export async function queryEventGroups(analytics: AnalyticsSQLBinding, since: Date, until: Date): Promise<EventGroup[]> {
	const res = await analytics.query<Record<string, unknown>>({
		query: GROUP_QUERY,
		params: { since: since.toISOString(), until: until.toISOString() },
	});
	return res.data.map(toGroup);
}

function toGroup(r: Record<string, unknown>): EventGroup {
	return {
		type: String(r.type ?? "") as EventType,
		a: String(r.a ?? ""),
		b: String(r.b ?? ""),
		c: String(r.c ?? ""),
		n: num(r.n),
		ms: num(r.ms),
		cost: num(r.cost),
	};
}

/** 결과 숫자가 문자열로 올 수도 있어(64비트 정수) 둘 다 받는다. */
function num(v: unknown): number {
	const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : 0;
	return Number.isFinite(n) ? n : 0;
}

// ── 묶음 합계 ───────────────────────────────────────────

export interface RequestStats {
	total: number;
	errors5xx: number;
	/** 경로별 5xx(많은 순) */
	errorsByRoute: { route: string; n: number }[];
	check5xx: number;
}

export function requestStats(groups: readonly EventGroup[]): RequestStats {
	const reqs = groups.filter((g) => g.type === "req");
	const errs = reqs.filter((g) => g.c === "5xx");
	const byRoute = new Map<string, number>();
	for (const g of errs) byRoute.set(g.a, (byRoute.get(g.a) ?? 0) + g.n);
	return {
		total: sum(reqs),
		errors5xx: sum(errs),
		errorsByRoute: [...byRoute].map(([route, n]) => ({ route, n })).sort((x, y) => y.n - x.n),
		check5xx: sum(errs.filter((g) => g.a === "/api/check")),
	};
}

export interface AiStats {
	calls: number;
	/** 타임아웃 + 오류(OpenAI 쪽 문제로 보는 것) */
	failures: number;
	byOutcome: Record<string, number>;
	byPurpose: Record<string, number>;
	costUsd: number;
	/** 실시간(재생성·조회 시점) 평균 소요 ms. 호출이 없으면 null */
	realtimeAvgMs: number | null;
}

export function aiStats(groups: readonly EventGroup[]): AiStats {
	const ai = groups.filter((g) => g.type === "ai");
	const byOutcome: Record<string, number> = {};
	const byPurpose: Record<string, number> = {};
	for (const g of ai) {
		byOutcome[g.b] = (byOutcome[g.b] ?? 0) + g.n;
		byPurpose[g.a] = (byPurpose[g.a] ?? 0) + g.n;
	}
	const realtime = ai.filter((g) => g.a === "realtime" || g.a === "view");
	const realtimeCalls = sum(realtime);
	return {
		calls: sum(ai),
		failures: (byOutcome.timeout ?? 0) + (byOutcome.ai_error ?? 0),
		byOutcome,
		byPurpose,
		costUsd: ai.reduce((s, g) => s + g.cost, 0),
		realtimeAvgMs: realtimeCalls > 0 ? realtime.reduce((s, g) => s + g.ms, 0) / realtimeCalls : null,
	};
}

export function frontendErrorCount(groups: readonly EventGroup[]): number {
	return sum(groups.filter((g) => g.type === "fe"));
}

export function shareCounts(groups: readonly EventGroup[]): Record<string, number> {
	const out: Record<string, number> = {};
	for (const g of groups.filter((x) => x.type === "share")) out[g.a] = (out[g.a] ?? 0) + g.n;
	return out;
}

function sum(gs: readonly EventGroup[]): number {
	return gs.reduce((s, g) => s + g.n, 0);
}
