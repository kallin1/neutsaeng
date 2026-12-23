import { describe, expect, it } from "vitest";
import type { SeasonResult } from "../shared/result.ts";
import { correctBetsText } from "./result.ts";

function seasonResult(success: boolean, betCounts: SeasonResult["betCounts"]): SeasonResult {
	return {
		goal: "매일 기타",
		startDate: "2026-12-29",
		endDate: "2026-12-31",
		successDays: success ? 3 : 1,
		joinedDays: 3,
		success,
		days: [],
		comment: "",
		betCounts,
		correctBets: success ? betCounts.success : betCounts.fail,
	};
}

describe("correctBetsText", () => {
	it("시즌 성공이고 성공에 건 친구가 있으면 적중 수", () => {
		expect(correctBetsText(seasonResult(true, { success: 3, fail: 1 }))).toBe("성공에 건 친구 3명 적중");
	});

	it("성공에 건 친구가 없으면 없다", () => {
		expect(correctBetsText(seasonResult(true, { success: 0, fail: 2 }))).toBeNull();
	});

	it("시즌 실패면 실패에 건 친구가 있어도 없다", () => {
		expect(correctBetsText(seasonResult(false, { success: 1, fail: 2 }))).toBeNull();
	});
});
