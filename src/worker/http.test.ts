import { describe, expect, it } from "vitest";
import { httpsRedirect, isSameOrigin, json, redirect, withSecurityHeaders } from "./http.ts";

describe("withSecurityHeaders", () => {
	it("보안 헤더를 붙이고 상태·본문·다른 헤더는 그대로 둔다", async () => {
		const res = withSecurityHeaders(json({ ok: true }, { status: 201 }));
		expect(res.status).toBe(201);
		expect(res.headers.get("x-frame-options")).toBe("DENY");
		expect(res.headers.get("content-security-policy")).toBe("frame-ancestors 'none'");
		expect(res.headers.get("x-content-type-options")).toBe("nosniff");
		expect(res.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
		expect(res.headers.get("strict-transport-security")).toBe("max-age=31536000");
		expect(res.headers.get("cache-control")).toBe("no-store");
		expect(await res.json()).toEqual({ ok: true });
	});

	it("리다이렉트의 위치와 쿠키를 잃지 않는다", () => {
		const res = withSecurityHeaders(redirect("/home", ["a=1", "b=2"]));
		expect(res.status).toBe(302);
		expect(res.headers.get("location")).toBe("/home");
		expect(res.headers.getSetCookie()).toEqual(["a=1", "b=2"]);
	});

	it("헤더가 잠긴 응답도 감싼다", () => {
		const locked = Response.redirect("https://example.com/", 302);
		expect(withSecurityHeaders(locked).headers.get("x-frame-options")).toBe("DENY");
	});
});

describe("isSameOrigin", () => {
	const APP = "https://neutsaeng.example";
	const req = (origin?: string) => new Request(`${APP}/api/check`, { method: "POST", headers: origin ? { origin } : {} });

	it("우리 주소에서 온 요청과 Origin 이 없는 요청은 통과", () => {
		expect(isSameOrigin(req(APP), APP)).toBe(true);
		expect(isSameOrigin(req(), APP)).toBe(true);
	});

	it("다른 사이트에서 온 요청은 막는다", () => {
		expect(isSameOrigin(req("https://evil.example"), APP)).toBe(false);
		expect(isSameOrigin(req("null"), APP)).toBe(false);
	});
});

describe("httpsRedirect", () => {
	const PROD = "https://neutsaeng.conoz.workers.dev";

	it("운영에서 http 로 오면 같은 경로·쿼리로 308", () => {
		const res = httpsRedirect(new URL("http://neutsaeng.conoz.workers.dev/s/abc?x=1"), PROD);
		expect(res?.status).toBe(308);
		expect(res?.headers.get("location")).toBe("https://neutsaeng.conoz.workers.dev/s/abc?x=1");
	});

	it("https 요청은 그대로", () => {
		expect(httpsRedirect(new URL("https://neutsaeng.conoz.workers.dev/api/home"), PROD)).toBeNull();
	});

	it("로컬 개발(APP_ORIGIN 이 http)은 그대로", () => {
		expect(httpsRedirect(new URL("http://localhost:5173/api/home"), "http://localhost:5173")).toBeNull();
	});

	it("다른 호스트로 들어와도 운영 주소로 보낸다", () => {
		const res = httpsRedirect(new URL("http://other.example/auth/kakao"), PROD);
		expect(res?.headers.get("location")).toBe("https://neutsaeng.conoz.workers.dev/auth/kakao");
	});
});
