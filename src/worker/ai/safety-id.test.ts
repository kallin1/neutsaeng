import { describe, expect, it } from "vitest";
import { safetyIdentifierOf } from "./safety-id.ts";

describe("safetyIdentifierOf", () => {
	it("같은 키·사용자면 같은 값, 사용자 ID 는 드러나지 않는다", async () => {
		const a = await safetyIdentifierOf("key", "kakao:12345");
		expect(a).toMatch(/^[0-9a-f]{32}$/);
		expect(a).toBe(await safetyIdentifierOf("key", "kakao:12345"));
		expect(a).not.toContain("12345");
	});

	it("사용자나 키가 다르면 값이 다르다", async () => {
		const a = await safetyIdentifierOf("key", "kakao:12345");
		expect(await safetyIdentifierOf("key", "kakao:12346")).not.toBe(a);
		expect(await safetyIdentifierOf("other", "kakao:12345")).not.toBe(a);
	});

	it("키가 없으면 보내지 않는다(undefined)", async () => {
		expect(await safetyIdentifierOf("", "kakao:12345")).toBeUndefined();
	});
});
