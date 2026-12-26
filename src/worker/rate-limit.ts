import { routeLabel } from "./metrics.ts";

/**
 * 요청 수 제한. Cloudflare Rate Limiting 바인딩과 Worker 인스턴스 메모리 카운터를 같이 쓴다. D1 을 쓰지 않아 요청마다 비용이 늘지 않는다.
 * 바인딩은 데이터센터별 근사치라 운영에서 한 IP 의 1분 600회에도 막지 못했다(12/24). 그래서 같은 인스턴스로 몰리는 요청은
 * 메모리 카운터가 직접 센다. 둘 중 하나라도 넘으면 막는다. 기준 수치는 cloudflare.config.ts 한 곳에 있다. 세 단계로 본다.
 *   - IP: /api·/auth·/s 전부(감시용 /api/health 제외). 통신사 NAT 로 여러 사람이 IP 하나를 쓰므로 넉넉하게.
 *   - 계정: 로그인한 사람의 /api 요청.
 *   - 엄격: 체크·실패·베팅(POST /api/check, /api/fail, /api/bets)은 계정당 더 적게.
 * 바인딩이 없거나 오류가 나면 바인딩 쪽은 막지 않는다(제한 때문에 서비스가 멈추지 않게). 메모리 카운터는 그래도 센다.
 */

export type Limiter = { limit(options: { key: string }): Promise<{ success: boolean }> };

type RateLimitRule = { limit: number; period: number };

export type RateLimitEnv = {
	RATE_LIMITS?: Record<LimitedBy, RateLimitRule>;
	RL_IP?: Limiter;
	RL_USER?: Limiter;
	RL_STRICT?: Limiter;
};

export type LimitedBy = "ip" | "user" | "strict";

/** 감시용 경로는 외부 감시가 자주 부르므로 세지 않는다. */
export function isExempt(pathname: string): boolean {
	return pathname === "/api/health" || pathname === "/api/health/cron";
}

/** 체크·실패·베팅: 계정당 더 엄격하게 센다. */
export function isStrict(method: string, pathname: string): boolean {
	return method === "POST" && (pathname === "/api/check" || pathname === "/api/fail" || pathname === "/api/bets");
}

/** 키를 셀 수 있는 최대 개수. 넘으면 끝난 창부터 지우고, 그래도 많으면 비운다(메모리가 끝없이 늘지 않게). */
const MAX_LOCAL_KEYS = 10_000;

/**
 * 인스턴스 메모리 고정 창 카운터. 인스턴스가 바뀌면 처음부터 센다(그래서 바인딩과 같이 쓴다).
 */
export class LocalLimiter {
	private readonly windows = new Map<string, { start: number; count: number; periodMs: number }>();

	/** 이번 요청을 세고, 기준 안이면 true */
	hit({ limit, period }: RateLimitRule, key: string, now: number): boolean {
		const periodMs = period * 1000;
		const w = this.windows.get(key);
		if (!w || now - w.start >= periodMs) {
			if (!w && this.windows.size >= MAX_LOCAL_KEYS) this.sweep(now);
			this.windows.set(key, { start: now, count: 1, periodMs });
			return 1 <= limit;
		}
		w.count += 1;
		return w.count <= limit;
	}

	get size(): number {
		return this.windows.size;
	}

	private sweep(now: number): void {
		for (const [key, w] of this.windows) if (now - w.start >= w.periodMs) this.windows.delete(key);
		if (this.windows.size >= MAX_LOCAL_KEYS) this.windows.clear();
	}
}

/** 인스턴스가 살아 있는 동안 요청끼리 같이 쓴다. */
const sharedLocal = new LocalLimiter();

async function allowed(env: RateLimitEnv, local: LocalLimiter, now: number, name: LimitedBy, key: string): Promise<boolean> {
	const rule = env.RATE_LIMITS?.[name];
	if (rule && !local.hit(rule, key, now)) return false;
	const limiter = { ip: env.RL_IP, user: env.RL_USER, strict: env.RL_STRICT }[name];
	if (!limiter) return true;
	try {
		return (await limiter.limit({ key })).success;
	} catch (e) {
		// 막지는 않지만 제한이 꺼진 것과 같으니 로그로 드러낸다(키는 남기지 않는다).
		console.error(JSON.stringify({ event: "rate_limit.error", limiter: name, error: e instanceof Error ? e.message : "unknown" }));
		return true;
	}
}

/**
 * 막아야 하면 무엇에 걸렸는지, 아니면 null.
 * userId 는 세션 확인이 필요할 때만 부른다(IP 에서 이미 걸리면 서명 확인을 하지 않는다).
 */
export async function checkRateLimit(
	env: RateLimitEnv,
	req: { method: string; pathname: string; ip: string | null },
	userId: () => Promise<string | null>,
	local: LocalLimiter = sharedLocal,
	now: number = Date.now(),
): Promise<LimitedBy | null> {
	if (isExempt(req.pathname)) return null;
	if (!(await allowed(env, local, now, "ip", `ip:${req.ip ?? "unknown"}`))) return "ip";
	if (!req.pathname.startsWith("/api/")) return null;

	const id = await userId();
	if (!id) return null; // 로그인 안 한 요청은 핸들러가 401 로 돌려보내거나(공유 페이지 조회) IP 로만 센다.
	if (!(await allowed(env, local, now, "user", `user:${id}`))) return "user";
	if (isStrict(req.method, req.pathname) && !(await allowed(env, local, now, "strict", `strict:${id}`))) return "strict";
	return null;
}

export const RETRY_AFTER_SECONDS = 60;

/** 429. 어떤 기준에 걸렸는지는 응답에 넣지 않는다. */
export function tooManyRequests(): Response {
	return new Response(JSON.stringify({ ok: false, error: "rate_limited" }), {
		status: 429,
		headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "retry-after": String(RETRY_AFTER_SECONDS) },
	});
}

/** 로그에는 경로 종류와 기준만 남긴다(IP·사용자 ID 는 남기지 않는다). */
export function logRateLimited(pathname: string, by: LimitedBy): void {
	console.log(JSON.stringify({ event: "rate_limit.hit", route: routeLabel(pathname), by }));
}
