import { afterEach, describe, expect, it, vi } from "vitest";
import { homeTimingOf } from "./homeTiming.ts";

describe("homeTimingOf", () => {
	it("리다이렉트를 뺀 시간과 요청 수", () => {
		expect(homeTimingOf(["/api/me", "/api/home"], false, 50, 650.4)).toEqual({ ms: 600, session: "valid", requests: 2 });
	});

	it("세션을 갱신하고 들어온 접속을 구분한다", () => {
		const paths = ["/api/me", "/auth/refresh", "/api/me", "/api/home"];
		expect(homeTimingOf(paths, false, 0, 10)).toEqual({ ms: 10, session: "refreshed", requests: 4 });
		expect(homeTimingOf(["/auth/entry"], true, 0, 10)).toEqual({ ms: 10, session: "refreshed", requests: 1 });
	});
});

describe("홈 표시 시간 보고", () => {
	afterEach(() => vi.unstubAllGlobals());

	async function open(pathname: string, visibilityState = "visible") {
		vi.resetModules();
		const sendBeacon = vi.fn((_url: string, _body: Blob) => true);
		const document = Object.assign(new EventTarget(), { visibilityState });
		vi.stubGlobal("location", { pathname });
		vi.stubGlobal("document", document);
		vi.stubGlobal("navigator", { sendBeacon });
		vi.stubGlobal("requestAnimationFrame", (run: () => void) => run());
		vi.stubGlobal("fetch", async (path: string) => Response.json({ ok: true }, { status: refreshed || path === "/auth/refresh" ? 200 : 401 }));
		let refreshed = false;
		const timing = await import("./homeTiming.ts");
		const session = await import("./session.ts");
		timing.watchHomeTiming();
		return {
			...timing,
			document,
			sendBeacon,
			enterExpired: async () => {
				const entering = session.apiFetch("/api/me");
				await Promise.resolve();
				refreshed = true;
				await entering;
				await session.apiFetch("/api/home");
			},
		};
	}

	it("만료된 세션으로 들어오면 401 과 갱신까지 요청 4개로 한 번만 보낸다", async () => {
		const page = await open("/home");
		await page.enterExpired();
		page.reportHomeReady();
		page.reportHomeReady();
		expect(page.sendBeacon).toHaveBeenCalledTimes(1);
		const [url, body] = page.sendBeacon.mock.calls[0]!;
		expect(url).toBe("/api/home-timing");
		expect(JSON.parse(await body.text())).toMatchObject({ session: "refreshed", requests: 4 });
	});

	it("다른 화면으로 들어왔거나 탭이 가려졌으면 보내지 않는다", async () => {
		const other = await open("/friends");
		other.reportHomeReady();
		expect(other.sendBeacon).not.toHaveBeenCalled();
		const hidden = await open("/home", "hidden");
		hidden.reportHomeReady();
		expect(hidden.sendBeacon).not.toHaveBeenCalled();
		const left = await open("/home");
		left.document.dispatchEvent(new Event("visibilitychange"));
		left.reportHomeReady();
		expect(left.sendBeacon).not.toHaveBeenCalled();
	});
});
