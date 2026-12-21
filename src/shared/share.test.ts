import { describe, expect, it } from "vitest";
import { isShareId, shareIdFromNext } from "./share.ts";

describe("isShareId", () => {
	it("base64url 22자만 받는다", () => {
		expect(isShareId("AbCdEfGhIjKlMnOpQr_-09")).toBe(true);
		expect(isShareId("AbCdEfGhIjKlMnOpQr_-0")).toBe(false);
		expect(isShareId("AbCdEfGhIjKlMnOpQr_-090")).toBe(false);
		expect(isShareId("AbCdEfGhIjKlMnOpQr+/09")).toBe(false);
		expect(isShareId("AbCdEfGhIjKlMnOpQr.-09")).toBe(false);
		expect(isShareId("")).toBe(false);
	});
});

describe("shareIdFromNext", () => {
	const ID = "AbCdEfGhIjKlMnOpQr_-09";

	it("/s/<ID> 꼴이면 ID", () => {
		expect(shareIdFromNext(`/s/${ID}`)).toBe(ID);
	});

	it("없거나 다른 경로·외부 주소·ID 형식이 다르면 null", () => {
		for (const next of [
			null,
			"",
			"/home",
			`/s/${ID}/`,
			`/s/${ID}?x=1`,
			`//evil.example/s/${ID}`,
			`https://evil.example/s/${ID}`,
			`/s/${ID}x`,
			"/s/short",
			`/s/../${ID}`,
		]) {
			expect(shareIdFromNext(next)).toBeNull();
		}
	});
});
