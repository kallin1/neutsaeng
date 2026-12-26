import { describe, expect, it } from "vitest";
import type { AppEnv } from "../env.ts";
import { handleApi } from "./api.ts";

const APP = "https://neutsaeng.example";
const env = { APP_ORIGIN: APP, SESSION_SIGNING_KEY: "test-signing-key" } as unknown as AppEnv;

function call(method: string, path: string, origin?: string): Promise<Response> {
	const url = new URL(path, APP);
	return handleApi(new Request(url, { method, headers: origin ? { origin } : {} }), env, url);
}

describe("handleApi 의 Origin 확인", () => {
	it.each([
		["POST", "/api/check"],
		["POST", "/api/copy"],
		["POST", "/api/fail"],
		["POST", "/api/cards/open"],
		["POST", "/api/goal"],
		["PUT", "/api/goal"],
		["PATCH", "/api/me"],
		["POST", "/api/bets"],
		["POST", "/api/reveals"],
		["POST", "/api/client-error"],
		["POST", "/api/share/abc/view"],
	])("다른 사이트에서 온 %s %s 는 403", async (method, path) => {
		const res = await call(method, path, "https://evil.example");
		expect(res.status).toBe(403);
		expect(await res.json()).toEqual({ ok: false, error: "forbidden" });
	});

	it("우리 화면이나 Origin 없는 쓰기 요청은 핸들러까지 간다(세션이 없어 401)", async () => {
		expect((await call("POST", "/api/check", APP)).status).toBe(401);
		expect((await call("POST", "/api/check")).status).toBe(401);
	});

	it("조회 요청은 Origin 을 보지 않는다", async () => {
		expect((await call("GET", "/api/me", "https://evil.example")).status).toBe(401);
	});
});
