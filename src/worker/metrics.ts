// 감시용 이벤트를 Analytics Engine(EVENTS) 에 쓴다. 감시 cron 이 ANALYTICS(SQL) 로 읽는다(monitor/queries.ts).
// D1 에 쓰지 않는 이유: 요청마다 D1 쓰기 1행이 늘어 D1 무료 한도를 같이 먹는다.
// 사용자 ID·목표·한 줄 기록·이름은 넣지 않는다. 경로는 ID 를 지운 이름(routeLabel)만 넣는다.
// writeDataPoint 는 기다리지 않고 바로 돌아오며, 여기서 실패해도 요청 처리에는 영향이 없다.

import type { AiCallObservation, AiTokenUsage } from "../copy/index.ts";
import { AI_PRICE_PER_MTOK } from "./monitor/config.ts";

/**
 * 이벤트 한 줄의 칸 배치. 종류가 달라도 칸 번호를 맞춰 두어 감시 쿼리 하나로 다 읽는다.
 *
 * perf(홈이 보일 때까지): index1 "perf", blob1 화면 경로, blob2 세션 valid/refreshed, blob4 배포 버전 ID, double1 걸린 ms, double2 요청 수
 *
 * | 칸      | req(요청)        | ai(AI 호출)            | fe(프론트 오류) | share(공유)  |
 * | index1  | "req"            | "ai"                   | "fe"            | "share"      |
 * | blob1   | 경로 이름        | 용도 pregen/realtime/view | 화면 경로 이름 | 동작         |
 * | blob2   | 메서드           | 결과 ok/timeout/...    | 오류 이름       |              |
 * | blob3   | 상태 묶음 2xx/5xx | 모델                  | 발생 위치       |              |
 * | blob4   | 배포 버전 ID     | 배포 버전 ID           | 배포 버전 ID    | 배포 버전 ID |
 * | double1 | 소요 ms          | 소요 ms                |                 |              |
 * | double2 | 상태 코드        | 입력 토큰              |                 |              |
 * | double3 |                  | 캐시 입력 토큰         |                 |              |
 * | double4 |                  | 출력 토큰              |                 |              |
 * | double5 |                  | 비용 USD               |                 |              |
 */
export type EventType = "req" | "ai" | "fe" | "share" | "perf";
export type AiPurpose = "pregen" | "realtime" | "view";
export type ShareAction = "link_created" | "view" | "signup";

export interface MetricsEnv {
	EVENTS?: AnalyticsEngineDataset;
	CF_VERSION_METADATA?: WorkerVersionMetadata;
}

function write(env: MetricsEnv, type: EventType, blobs: string[], doubles: number[] = []): void {
	try {
		env.EVENTS?.writeDataPoint({
			indexes: [type],
			blobs: [...blobs, ...Array(3 - blobs.length).fill(""), versionOf(env)],
			doubles,
		});
	} catch (e) {
		console.warn(JSON.stringify({ event: "metrics.write_failed", type, error: String(e) }));
	}
}

function versionOf(env: MetricsEnv): string {
	return env.CF_VERSION_METADATA?.id ?? "";
}

export function recordRequest(env: MetricsEnv, r: { pathname: string; method: string; status: number; ms: number }): void {
	write(env, "req", [routeLabel(r.pathname), r.method, statusClass(r.status)], [r.ms, r.status]);
}

export function recordAiCall(env: MetricsEnv, purpose: AiPurpose, model: string, call: AiCallObservation): void {
	const u = call.usage;
	write(env, "ai", [purpose, call.outcome, model], [
		call.ms,
		u?.inputTokens ?? 0,
		u?.cachedTokens ?? 0,
		u?.outputTokens ?? 0,
		u ? aiCostUsd(u) : 0,
	]);
}

export function recordFrontendError(env: MetricsEnv, e: { route: string; name: string; where: string }): void {
	write(env, "fe", [e.route, e.name, e.where]);
}

export function recordShare(env: MetricsEnv, action: ShareAction): void {
	write(env, "share", [action]);
}

export interface HomeTimingEvent {
	ms: number;
	session: "valid" | "refreshed";
	requests: number;
}

export function recordHomeTiming(env: MetricsEnv, t: HomeTimingEvent): void {
	write(env, "perf", ["/home", t.session], [t.ms, t.requests]);
}

export function aiCostUsd(u: AiTokenUsage): number {
	const uncached = Math.max(0, u.inputTokens - u.cachedTokens);
	return (
		(uncached * AI_PRICE_PER_MTOK.input + u.cachedTokens * AI_PRICE_PER_MTOK.cachedInput + u.outputTokens * AI_PRICE_PER_MTOK.output) /
		1_000_000
	);
}

export function statusClass(status: number): string {
	return `${Math.floor(status / 100)}xx`;
}

/**
 * 경로를 ID 없는 이름으로. 공유 링크 ID 같은 값이 지표에 남지 않고, 같은 기능끼리 묶이게 한다.
 * 모르는 경로는 "other" — 아무 경로나 찔러도 칸 값이 늘어나지 않는다.
 */
export function routeLabel(pathname: string): string {
	if (pathname.startsWith("/s/")) return "/s/:id";
	if (/^\/api\/share\/[^/]+\/view$/.test(pathname)) return "/api/share/:id/view";
	if (pathname.startsWith("/api/share/")) return "/api/share/:id";
	if (KNOWN_ROUTES.has(pathname)) return pathname;
	if (/^\/auth\/(kakao|google)(\/callback)?$/.test(pathname)) return pathname;
	if (pathname.startsWith("/auth/")) return "/auth/other";
	if (pathname.startsWith("/api/")) return "/api/other";
	return SCREEN_ROUTES.has(pathname) ? pathname : "other";
}

const KNOWN_ROUTES = new Set([
	"/api/health",
	"/api/health/cron",
	"/api/me",
	"/api/home",
	"/api/home-timing",
	"/api/cards",
	"/api/cards/open",
	"/api/goal",
	"/api/check",
	"/api/fail",
	"/api/copy",
	"/api/result",
	"/api/bets",
	"/api/bets/mine",
	"/api/friends",
	"/api/reveals",
	"/api/client-error",
	"/auth/entry",
	"/auth/refresh",
	"/auth/logout",
	"/auth/withdraw",
	"/auth/join",
]);

/** 프론트 오류 보고에 오는 화면 경로(src/web/router.tsx). 그 밖의 값은 "other". */
const SCREEN_ROUTES = new Set([
	"/",
	"/login",
	"/join",
	"/privacy",
	"/goal",
	"/start",
	"/goal/edit",
	"/home",
	"/history",
	"/account",
	"/friends",
	"/bets",
	"/card/day",
	"/card/result",
	"/card/meme",
]);
