import { afterEach, describe, expect, it, vi } from "vitest";
import type { AccountView } from "../shared/me.ts";
import { accountAfter, apiFetch, fetchMe, withdraw } from "./session.ts";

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
	it("로그인했으면 내 정보", async () => {
		stubFetch({ "/api/me": [200] });
		expect(await fetchMe()).toEqual({ ok: true, user: { displayName: "참여자", provider: "kakao" } });
	});

	it("세션 갱신까지 실패한 401 은 unauthorized", async () => {
		stubFetch({ "/api/me": [401], "/auth/refresh": [401] });
		expect(await fetchMe()).toEqual({ ok: false, error: "unauthorized" });
	});

	it("5xx 는 server, 네트워크 오류는 network", async () => {
		stubFetch({ "/api/me": [503] });
		expect(await fetchMe()).toEqual({ ok: false, error: "server" });
		vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("offline"))));
		expect(await fetchMe()).toEqual({ ok: false, error: "network" });
	});
});

describe("accountAfter", () => {
	const before: AccountView = { displayName: "참여자", provider: "kakao", joinedDate: "2026-12-23" };
	const after: AccountView = { ...before, displayName: "지훈" };

	it("받았으면 새 값", () => {
		expect(accountAfter({ ok: true, user: after }, before)).toEqual(after);
		expect(accountAfter({ ok: true, user: after }, null)).toEqual(after);
	});

	it("로그인 안 됨이면 받아 둔 값이 있어도 null", () => {
		expect(accountAfter({ ok: false, error: "unauthorized" }, before)).toBeNull();
	});

	it("일시적 오류면 받아 둔 값, 처음 들어올 때는 null", () => {
		for (const error of ["server", "network"] as const) {
			expect(accountAfter({ ok: false, error }, before)).toEqual(before);
			expect(accountAfter({ ok: false, error }, null)).toBeNull();
		}
	});
});

describe("loadAccount", () => {
	type Session = typeof import("./session.ts");
	const account = { displayName: "참여자", provider: "kakao" };
	const home = { today: "2026-12-29", goal: null };

	/** 문서를 새로 연 것처럼 모듈을 다시 읽는다 */
	async function openPage(): Promise<Session> {
		vi.resetModules();
		return import("./session.ts");
	}

	function stubEntry(status: number, rest: Record<string, number[]> = {}) {
		const others = stubFetch(rest);
		const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
			String(input) === "/auth/entry"
				? Response.json(status === 200 ? { ok: true, user: account, home, refreshed: true } : { ok: false }, { status })
				: others(input, init),
		);
		vi.stubGlobal("fetch", fetch);
		return () => fetch.mock.calls.map(([input]) => String(input));
	}

	afterEach(() => vi.useRealTimers());

	it("처음 열 때는 요청 하나로 계정과 홈 데이터를 받는다", async () => {
		const sent = stubEntry(200);
		const page = await openPage();
		expect(await page.loadAccount(true)).toEqual(account);
		// 첫 화면(/)에서 홈으로 옮겨 와 한 번 더 확인해도 새로 보내지 않는다
		expect(await page.loadAccount(true)).toEqual(account);
		expect(page.takeEntryHome()).toEqual(home);
		expect(sent()).toEqual(["/auth/entry"]);
	});

	it("함께 받은 홈 데이터는 한 번만, 받은 직후에만 쓴다", async () => {
		vi.useFakeTimers({ toFake: ["performance"] });
		stubEntry(200);
		const page = await openPage();
		await page.loadAccount(true);
		expect(page.takeEntryHome()).toEqual(home);
		expect(page.takeEntryHome()).toBeNull();
		const late = await openPage();
		await late.loadAccount(true);
		vi.advanceTimersByTime(5000);
		expect(late.takeEntryHome()).toBeNull();
	});

	it("비로그인은 요청 하나로 끝난다", async () => {
		const sent = stubEntry(401);
		const page = await openPage();
		expect(await page.loadAccount(true)).toBeNull();
		expect(page.isServerUnreachable()).toBe(false);
		expect(sent()).toEqual(["/auth/entry"]);
	});

	it("접속 요청이 세션을 갱신하는 동안 401 을 받은 요청은 그 갱신을 기다린다", async () => {
		const sent = stubEntry(200, { "/api/result": [401, 200] });
		const page = await openPage();
		const [, res] = await Promise.all([page.loadAccount(), page.apiFetch("/api/result")]);
		expect(res.status).toBe(200);
		expect(sent()).not.toContain("/auth/refresh");
	});

	it("서버·네트워크 문제와 로그인이 풀린 것을 구분한다", async () => {
		stubEntry(429, { "/api/me": [401, 503], "/auth/refresh": [401] });
		const page = await openPage();
		await page.loadAccount();
		expect(page.isServerUnreachable()).toBe(true);
		await page.loadAccount();
		expect(page.isServerUnreachable()).toBe(false);
		vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("offline"))));
		const offline = await openPage();
		expect(await offline.loadAccount()).toBeNull();
		expect(offline.isServerUnreachable()).toBe(true);
	});

	it("일시적 오류면 앞서 받은 값(저장한 이름 반영), 로그아웃한 뒤에는 없다", async () => {
		stubEntry(200, { "/api/me": [503, 503, 503], "/auth/logout": [200] });
		const page = await openPage();
		const first = await page.loadAccount(true);
		page.takeEntryHome();
		expect(await page.loadAccount()).toEqual(first);
		// 이름을 저장한 뒤 revalidate 가 실패해도 새 이름
		page.rememberDisplayName("지훈");
		expect(await page.loadAccount()).toEqual({ ...first, displayName: "지훈" });
		await page.logout();
		expect(await page.loadAccount()).toBeNull();
	});

	it("쓰는 동안 액세스 쿠키가 만료됐어도 갱신되면 로그인한 사람, 갱신도 안 되면 아니다", async () => {
		stubEntry(200, { "/api/me": [401, 200, 401], "/auth/refresh": [200, 401] });
		const page = await openPage();
		await page.loadAccount();
		page.takeEntryHome();
		expect(await page.loadAccount()).not.toBeNull();
		expect(await page.loadAccount()).toBeNull();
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

describe("탭 여러 개", () => {
	type Session = typeof import("./session.ts");

	/** 탭마다 모듈을 따로 읽는다. 쿠키와 잠금은 함께 쓴다 */
	async function openTab(): Promise<Session> {
		vi.resetModules();
		return import("./session.ts");
	}

	/** 한 번 쓰면 없어지는 리프레시 토큰. 요청은 보낼 때의 쿠키를 싣고, 진 쪽의 응답은 쿠키를 지운다 */
	function stubServer() {
		const jar = { access: "", refresh: "r0" };
		const usable = new Set(["r0"]);
		let issued = 0;
		const refreshes: number[] = [];
		vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
			const path = String(input);
			const sent = { ...jar };
			await new Promise((resolve) => setTimeout(resolve, 5));
			if (path === "/auth/logout") {
				usable.delete(sent.refresh);
				Object.assign(jar, { access: "", refresh: "" });
				return Response.json({ ok: true });
			}
			if (path === "/auth/refresh") {
				const ok = usable.delete(sent.refresh);
				if (ok) usable.add(`r${++issued}`);
				await new Promise((resolve) => setTimeout(resolve, 5));
				Object.assign(jar, ok ? { access: "a", refresh: `r${issued}` } : { access: "", refresh: "" });
				refreshes.push(ok ? 200 : 401);
				return Response.json({ ok }, { status: ok ? 200 : 401 });
			}
			return Response.json({ ok: true, user: { displayName: "참여자" } }, { status: sent.access ? 200 : 401 });
		});
		return { jar, refreshes };
	}

	/** 이름이 같은 요청을 순서대로 실행하는 navigator.locks */
	function stubLocks() {
		let last: Promise<unknown> = Promise.resolve();
		const request = (_name: string, _options: unknown, run: () => Promise<unknown>) => {
			const mine = last.then(run);
			last = mine.catch(() => undefined);
			return mine;
		};
		vi.stubGlobal("navigator", { locks: { request } });
	}

	it("동시에 갱신해도 뒤에 온 탭이 새 쿠키로 갱신해 둘 다 로그인이 남는다", async () => {
		stubLocks();
		const { jar, refreshes } = stubServer();
		const [a, b] = [await openTab(), await openTab()];
		const results = await Promise.all([a.fetchMe(), b.fetchMe()]);
		expect(results.map((r) => r.ok)).toEqual([true, true]);
		expect(refreshes).toEqual([200, 200]);
		expect(jar).toEqual({ access: "a", refresh: "r2" });
	});

	it("다른 탭이 갱신하는 동안 로그아웃해도 로그아웃된 채로 남는다", async () => {
		stubLocks();
		const { jar } = stubServer();
		const [a, b] = [await openTab(), await openTab()];
		await Promise.all([a.refreshSession(), b.logout()]);
		expect(jar).toEqual({ access: "", refresh: "" });
	});

	it("잠금이 없는 브라우저는 바로 보낸다", async () => {
		vi.stubGlobal("navigator", {});
		stubServer();
		expect(await (await openTab()).refreshSession()).toBe(true);
	});

	it("다른 탭이 잠금을 놓지 않으면 5초 뒤 한 번만 보낸다", async () => {
		vi.useFakeTimers();
		try {
			const request = (_name: string, { signal }: { signal: AbortSignal }) =>
				new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
			vi.stubGlobal("navigator", { locks: { request } });
			const fetch = stubFetch({ "/auth/refresh": [200] });
			const refreshed = (await openTab()).refreshSession();
			await vi.advanceTimersByTimeAsync(4999);
			expect(fetch).not.toHaveBeenCalled();
			await vi.advanceTimersByTimeAsync(1);
			expect(await refreshed).toBe(true);
			expect(fetch).toHaveBeenCalledTimes(1);
		} finally {
			vi.useRealTimers();
		}
	});
});
