import { describe, expect, it } from "vitest";
import { json, redirect, withSecurityHeaders } from "./http.ts";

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
