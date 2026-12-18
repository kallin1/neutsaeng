import { afterEach, describe, expect, it, vi } from "vitest";
import { apiFetch, fetchMe, withdraw } from "./session.ts";

/** 경로별로 차례대로 줄 응답 상태 */
function stubFetch(responses: Record<string, number[]>) {
	const fetch = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
		const path = String(input);
		const status = responses[path]?.shift() ?? 500;
		return Response.json(status === 200 ? { ok: true, user: { displayName: "참여자", provider: "kakao" } } : { ok: false }, { status });
	});
	vi.stubGlobal("fetch", fetch);
	return fetch;
}

const paths = (fetch: ReturnType<typeof stubFetch>) => fetch.mock.calls.map(([input]) => String(input));

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("apiFetch", () => {
	it("401 이면 세션을 갱신하고 한 번 더 보낸다", async () => {
		const fetch = stubFetch({ "/api/me": [401, 200], "/auth/refresh": [200] });
		expect((await apiFetch("/api/me")).status).toBe(200);
		expect(paths(fetch)).toEqual(["/api/me", "/auth/refresh", "/api/me"]);
	});

	it("갱신도 실패하면 처음 401 을 그대로 돌려준다", async () => {
		const fetch = stubFetch({ "/api/me": [401], "/auth/refresh": [401] });
		expect((await apiFetch("/api/me")).status).toBe(401);
		expect(paths(fetch)).toEqual(["/api/me", "/auth/refresh"]);
	});

	it("동시에 401 을 받아도 갱신은 한 번만", async () => {
		const fetch = stubFetch({ "/api/me": [401, 401, 200, 200], "/auth/refresh": [200] });
		await Promise.all([apiFetch("/api/me"), apiFetch("/api/me")]);
		expect(paths(fetch).filter((p) => p === "/auth/refresh")).toHaveLength(1);
	});
});

describe("fetchMe", () => {
	it("로그인했으면 내 정보, 아니면 null", async () => {
		stubFetch({ "/api/me": [200] });
		expect(await fetchMe()).toEqual({ displayName: "참여자", provider: "kakao" });
		stubFetch({ "/api/me": [401], "/auth/refresh": [401] });
		expect(await fetchMe()).toBeNull();
	});

	it("네트워크 오류도 null", async () => {
		vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("offline"))));
		expect(await fetchMe()).toBeNull();
	});
});

describe("withdraw", () => {
	it("액세스 토큰이 만료됐으면 갱신하고 다시 보낸다", async () => {
		const fetch = stubFetch({ "/auth/withdraw": [401, 200], "/auth/refresh": [200] });
		expect(await withdraw()).toBe(true);
		expect(paths(fetch)).toEqual(["/auth/withdraw", "/auth/refresh", "/auth/withdraw"]);
		expect(fetch.mock.calls[0]![1]).toMatchObject({ method: "POST" });
	});

	it("실패하면 false", async () => {
		stubFetch({ "/auth/withdraw": [500] });
		expect(await withdraw()).toBe(false);
		vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("offline"))));
		expect(await withdraw()).toBe(false);
	});
});
