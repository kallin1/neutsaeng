import { describe, expect, it } from "vitest";
import { json, redirect, withFrameHeaders } from "./http.ts";

describe("withFrameHeaders", () => {
	it("iframe 에 넣지 못하게 하는 헤더를 붙이고 상태·본문·다른 헤더는 그대로 둔다", async () => {
		const res = withFrameHeaders(json({ ok: true }, { status: 201 }));
		expect(res.status).toBe(201);
		expect(res.headers.get("x-frame-options")).toBe("DENY");
		expect(res.headers.get("content-security-policy")).toBe("frame-ancestors 'none'");
		expect(res.headers.get("cache-control")).toBe("no-store");
		expect(await res.json()).toEqual({ ok: true });
	});

	it("리다이렉트의 위치와 쿠키를 잃지 않는다", () => {
		const res = withFrameHeaders(redirect("/home", ["a=1", "b=2"]));
		expect(res.status).toBe(302);
		expect(res.headers.get("location")).toBe("/home");
		expect(res.headers.getSetCookie()).toEqual(["a=1", "b=2"]);
	});

	it("헤더가 잠긴 응답도 감싼다", () => {
		const locked = Response.redirect("https://example.com/", 302);
		expect(withFrameHeaders(locked).headers.get("x-frame-options")).toBe("DENY");
	});
});
