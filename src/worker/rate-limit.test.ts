import { describe, expect, it, vi } from "vitest";
import { checkRateLimit, isStrict, type Limiter, LocalLimiter, tooManyRequests } from "./rate-limit.ts";

const RATE_LIMITS = {
	ip: { limit: 300, period: 60 },
	user: { limit: 120, period: 60 },
	strict: { limit: 10, period: 60 },
};

/** 키마다 limit 번까지만 통과시키는 가짜 제한기 */
function fakeLimiter(limit: number) {
	const counts = new Map<string, number>();
	const limiter: Limiter & { keys: string[] } = {
		keys: [],
		async limit({ key }) {
			limiter.keys.push(key);
			const n = (counts.get(key) ?? 0) + 1;
			counts.set(key, n);
			return { success: n <= limit };
		},
	};
	return limiter;
}

const user = (id: string | null) => vi.fn(async () => id);
const req = (method: string, pathname: string, ip: string | null = "1.1.1.1") => ({ method, pathname, ip });

describe("checkRateLimit", () => {
	it("IP 기준을 넘으면 ip 이고, 세션 확인은 하지 않는다", async () => {
		const env = { RATE_LIMITS, RL_IP: fakeLimiter(2), RL_USER: fakeLimiter(100), RL_STRICT: fakeLimiter(100) };
		const userId = user("u1");
		expect(await checkRateLimit(env, req("GET", "/api/home"), userId)).toBeNull();
		expect(await checkRateLimit(env, req("GET", "/api/home"), userId)).toBeNull();
		userId.mockClear();
		expect(await checkRateLimit(env, req("GET", "/api/home"), userId)).toBe("ip");
		expect(userId).not.toHaveBeenCalled();
		// 다른 IP 는 따로 센다
		expect(await checkRateLimit(env, req("GET", "/api/home", "2.2.2.2"), userId)).toBeNull();
	});

	it("IP 가 없으면 unknown 키로 센다", async () => {
		const env = { RATE_LIMITS, RL_IP: fakeLimiter(10) };
		await checkRateLimit(env, req("GET", "/auth/kakao", null), user(null));
		expect(env.RL_IP.keys).toEqual(["ip:unknown"]);
	});

	it("감시용 /api/health 는 세지 않는다", async () => {
		const env = { RATE_LIMITS, RL_IP: fakeLimiter(0), RL_USER: fakeLimiter(0) };
		expect(await checkRateLimit(env, req("HEAD", "/api/health"), user("u1"))).toBeNull();
		expect(await checkRateLimit(env, req("GET", "/api/health/cron"), user("u1"))).toBeNull();
		expect(env.RL_IP.keys).toEqual([]);
	});

	it("/auth·/s 는 IP 로만 세고 계정은 보지 않는다", async () => {
		const env = { RATE_LIMITS, RL_IP: fakeLimiter(100), RL_USER: fakeLimiter(0) };
		const userId = user("u1");
		expect(await checkRateLimit(env, req("POST", "/auth/refresh"), userId)).toBeNull();
		expect(await checkRateLimit(env, req("GET", "/s/abc"), userId)).toBeNull();
		expect(userId).not.toHaveBeenCalled();
	});

	it("로그인한 사람은 계정 기준으로도 센다. 계정마다 따로", async () => {
		const env = { RATE_LIMITS, RL_IP: fakeLimiter(100), RL_USER: fakeLimiter(1) };
		expect(await checkRateLimit(env, req("GET", "/api/home"), user("u1"))).toBeNull();
		expect(await checkRateLimit(env, req("GET", "/api/friends"), user("u1"))).toBe("user");
		expect(await checkRateLimit(env, req("GET", "/api/home"), user("u2"))).toBeNull();
		expect(env.RL_USER.keys).toEqual(["user:u1", "user:u1", "user:u2"]);
	});

	it("로그인 안 한 /api 요청은 IP 로만 센다(공유 페이지 조회)", async () => {
		const env = { RATE_LIMITS, RL_IP: fakeLimiter(100), RL_USER: fakeLimiter(0), RL_STRICT: fakeLimiter(0) };
		expect(await checkRateLimit(env, req("GET", "/api/share/abc"), user(null))).toBeNull();
		expect(env.RL_USER.keys).toEqual([]);
	});

	it("체크·베팅은 엄격 기준을 따로 센다", async () => {
		const env = { RATE_LIMITS, RL_IP: fakeLimiter(100), RL_USER: fakeLimiter(100), RL_STRICT: fakeLimiter(2) };
		const u = user("u1");
		expect(await checkRateLimit(env, req("POST", "/api/check"), u)).toBeNull();
		expect(await checkRateLimit(env, req("POST", "/api/bets"), u)).toBeNull();
		expect(await checkRateLimit(env, req("POST", "/api/bets"), u)).toBe("strict");
		// 다른 API 는 엄격 기준에 걸리지 않는다
		expect(await checkRateLimit(env, req("GET", "/api/home"), u)).toBeNull();
		expect(env.RL_STRICT.keys).toEqual(["strict:u1", "strict:u1", "strict:u1"]);
	});

	it("바인딩이 없거나 오류가 나면 막지 않고, 오류는 로그로 남긴다(키 없이)", async () => {
		expect(await checkRateLimit({ RATE_LIMITS }, req("POST", "/api/check"), user("u1"))).toBeNull();
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		try {
			const broken: Limiter = { limit: () => Promise.reject(new Error("down")) };
			expect(await checkRateLimit({ RATE_LIMITS, RL_IP: broken, RL_USER: broken, RL_STRICT: broken }, req("POST", "/api/check"), user("u1"))).toBeNull();
			const lines = log.mock.calls.map(([l]) => String(l));
			expect(lines.map((l) => JSON.parse(l).limiter)).toEqual(["ip", "user", "strict"]);
			expect(lines.join("\n")).toContain('"event":"rate_limit.error"');
			expect(lines.join("\n")).not.toMatch(/1\.1\.1\.1|u1/);
		} finally {
			log.mockRestore();
		}
	});
});

describe("isStrict", () => {
	it.each([
		["POST", "/api/check", true],
		["POST", "/api/bets", true],
		["POST", "/api/fail", true],
		["GET", "/api/bets/mine", false],
		["POST", "/api/copy", false],
		["GET", "/api/check", false],
	])("%s %s → %s", (method, path, expected) => {
		expect(isStrict(method, path)).toBe(expected);
	});
});

describe("tooManyRequests", () => {
	it("429, Retry-After 60, 어떤 기준인지는 넣지 않는다", async () => {
		const res = tooManyRequests();
		expect(res.status).toBe(429);
		expect(res.headers.get("retry-after")).toBe("60");
		expect(await res.json()).toEqual({ ok: false, error: "rate_limited" });
	});
});

describe("메모리 카운터(바인딩이 막지 못할 때)", () => {
	/** 언제나 통과시키는 바인딩(운영에서 본 모습) */
	const open: Limiter = { limit: async () => ({ success: true }) };
	const T0 = 1_000_000;

	it("바인딩이 통과시켜도 IP 기준을 넘으면 ip", async () => {
		const local = new LocalLimiter();
		const env = { RATE_LIMITS, RL_IP: open, RL_USER: open, RL_STRICT: open };
		for (let i = 0; i < RATE_LIMITS.ip.limit; i++) {
			expect(await checkRateLimit(env, req("GET", "/auth/kakao"), user(null), local, T0 + i)).toBeNull();
		}
		expect(await checkRateLimit(env, req("GET", "/auth/kakao"), user(null), local, T0 + 1000)).toBe("ip");
		// 다른 IP 는 따로
		expect(await checkRateLimit(env, req("GET", "/auth/kakao", "2.2.2.2"), user(null), local, T0 + 1000)).toBeNull();
	});

	it("창(60초)이 지나면 다시 센다", async () => {
		const local = new LocalLimiter();
		for (let i = 0; i <= RATE_LIMITS.ip.limit; i++) local.hit(RATE_LIMITS.ip, "ip:x", T0);
		expect(local.hit(RATE_LIMITS.ip, "ip:x", T0 + 59_999)).toBe(false);
		expect(local.hit(RATE_LIMITS.ip, "ip:x", T0 + 60_000)).toBe(true);
	});

	it("바인딩이 없어도 계정·체크 기준을 센다", async () => {
		const local = new LocalLimiter();
		const post = () => checkRateLimit({ RATE_LIMITS }, req("POST", "/api/check"), user("u1"), local, T0);
		for (let i = 0; i < RATE_LIMITS.strict.limit; i++) expect(await post()).toBeNull();
		expect(await post()).toBe("strict");
	});

	it("바인딩이 오류를 내도 메모리 카운터는 막는다", async () => {
		const local = new LocalLimiter();
		const broken: Limiter = { limit: async () => { throw new Error("boom"); } };
		const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
		for (let i = 0; i < RATE_LIMITS.ip.limit; i++) await checkRateLimit({ RATE_LIMITS, RL_IP: broken }, req("GET", "/s/abc"), user(null), local, T0);
		expect(await checkRateLimit({ RATE_LIMITS, RL_IP: broken }, req("GET", "/s/abc"), user(null), local, T0)).toBe("ip");
		spy.mockRestore();
	});

	it("키가 너무 많아지면 끝난 창부터 지워 크기를 묶는다", () => {
		const local = new LocalLimiter();
		for (let i = 0; i < 10_000; i++) local.hit(RATE_LIMITS.ip, `ip:${i}`, T0);
		expect(local.size).toBe(10_000);
		// 60초 뒤 새 키: 전부 끝난 창이라 지워지고 새 키만 남는다
		local.hit(RATE_LIMITS.ip, "ip:new", T0 + 60_000);
		expect(local.size).toBe(1);
		// 아직 세는 중인 키로 꽉 차면 비운다
		for (let i = 0; i < 9_999; i++) local.hit(RATE_LIMITS.ip, `ip:b${i}`, T0 + 60_000);
		local.hit(RATE_LIMITS.ip, "ip:overflow", T0 + 60_001);
		expect(local.size).toBe(1);
	});

	it("기준 수치가 없어도 바인딩은 막는다", async () => {
		expect(await checkRateLimit({ RL_IP: fakeLimiter(0) }, req("GET", "/s/abc"), user(null), new LocalLimiter(), T0)).toBe("ip");
	});
});
