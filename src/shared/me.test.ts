import { describe, expect, it } from "vitest";
import { dayResultsOf, normalizeDisplayName } from "./me.ts";

const base = { startDate: "2026-12-22", endDate: "2026-12-31", judgments: new Map<string, boolean>(), checkDates: new Set<string>() };

describe("dayResultsOf", () => {
	it("시작일부터 어제까지. 판정이 있으면 판정대로", () => {
		const judgments = new Map([
			["2026-12-22", true],
			["2026-12-23", false],
		]);
		expect(dayResultsOf({ ...base, today: "2026-12-24", judgments })).toEqual({
			"2026-12-22": "success",
			"2026-12-23": "fail",
		});
	});

	it("판정 전(04:00~04:05)이면 체크 유무로", () => {
		const r = dayResultsOf({ ...base, today: "2026-12-24", checkDates: new Set(["2026-12-23"]) });
		expect(r).toEqual({ "2026-12-22": "fail", "2026-12-23": "success" });
	});

	it("판정이 있으면 체크보다 판정이 먼저", () => {
		const r = dayResultsOf({
			...base,
			today: "2026-12-23",
			judgments: new Map([["2026-12-22", false]]),
			checkDates: new Set(["2026-12-22"]),
		});
		expect(r).toEqual({ "2026-12-22": "fail" });
	});

	it("등록 당일이면 지난 날이 없다", () => {
		expect(dayResultsOf({ ...base, today: "2026-12-22" })).toEqual({});
	});

	it("12/31 → 1/1: 시즌이 끝난 뒤에도 끝 날짜까지만", () => {
		const r = dayResultsOf({ ...base, startDate: "2026-12-30", today: "2027-01-01", checkDates: new Set(["2026-12-31"]) });
		expect(r).toEqual({ "2026-12-30": "fail", "2026-12-31": "success" });
		expect(Object.keys(dayResultsOf({ ...base, startDate: "2026-12-30", today: "2027-01-05" }))).toEqual(["2026-12-30", "2026-12-31"]);
	});
});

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
