import { describe, expect, it } from "vitest";
import { normalizeDisplayName } from "./me.ts";

describe("normalizeDisplayName", () => {
	it("앞뒤 공백을 빼고 안쪽 연속 공백은 하나로", () => {
		expect(normalizeDisplayName("  민지   짱 ")).toBe("민지 짱");
	});

	it("1~10자(이모지는 한 글자)만 받는다", () => {
		expect(normalizeDisplayName("가")).toBe("가");
		expect(normalizeDisplayName("🙂".repeat(10))).toBe("🙂".repeat(10));
		expect(normalizeDisplayName("가".repeat(11))).toBeNull();
		expect(normalizeDisplayName("   ")).toBeNull();
	});

	it("문자열이 아니거나 제어 문자가 있으면 null", () => {
		expect(normalizeDisplayName(undefined)).toBeNull();
		expect(normalizeDisplayName(3)).toBeNull();
		expect(normalizeDisplayName("민\u0000지")).toBeNull();
	});
});
