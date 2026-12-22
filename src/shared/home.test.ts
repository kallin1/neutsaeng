import { describe, expect, it } from "vitest";
import { dayResultsOf } from "./home.ts";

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
