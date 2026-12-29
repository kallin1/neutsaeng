import { describe, expect, it } from "vitest";
import { betLabel, betPhrase, isBetOpen, isResultDecided } from "./bet.ts";
import { addDays, SEASON_LAST_DAY } from "./day.ts";
import { type GoalPeriod, goalPeriodFrom } from "./goal.ts";
import type { DayResult } from "./home.ts";
import { isSeasonSuccess } from "./season.ts";

/** 12/31 까지 days 일 참여하는 기간 */
function periodOf(days: number): GoalPeriod {
	return goalPeriodFrom(addDays(SEASON_LAST_DAY, 1 - days))!;
}

/** 시작일부터 past 순서대로 지난 날의 결과 */
function resultsOf(period: GoalPeriod, past: DayResult[]): Record<string, DayResult> {
	return Object.fromEntries(past.map((r, i) => [addDays(period.startDate, i), r]));
}

const patterns = (n: number): DayResult[][] => (n === 0 ? [[]] : patterns(n - 1).flatMap((p) => [[...p, "success" as const], [...p, "fail" as const]]));

describe("betLabel, betPhrase", () => {
	it.each([
		[2, 2],
		[6, 4],
		[9, 6],
	])("%i일 참여면 %i일로 말한다", (joined, pass) => {
		expect(betLabel("success", joined)).toBe(`${pass}일 이상`);
		expect(betLabel("fail", joined)).toBe(`${pass}일 미만`);
		expect(betPhrase("success", joined)).toBe(`${pass}일 이상 한다`);
		expect(betPhrase("fail", joined)).toBe(`${pass}일 이상은 못\u00a0한다`);
	});

	it("참여 일수를 모르면 비율로 말한다", () => {
		expect(betLabel("success", null)).toBe("2/3 이상");
		expect(betLabel("fail", null)).toBe("2/3 미만");
	});
});

describe("isBetOpen", () => {
	it("결과가 정해져도 시즌 마지막 날까지 열려 있고, 시즌이 끝나면 닫힌다", () => {
		const period = periodOf(6); // 12/26~12/31
		expect(isBetOpen({ ...period, today: "2026-12-26" })).toBe(true);
		expect(isBetOpen({ ...period, today: "2026-12-31" })).toBe(true);
		expect(isBetOpen({ ...period, today: "2027-01-01" })).toBe(false);
	});

	it("참여 1일이면 닫혀 있다", () => {
		expect(isBetOpen({ ...periodOf(1), today: "2026-12-31" })).toBe(false);
	});
});

describe("isResultDecided", () => {
	it("남은 날을 다 해도, 다 안 해도 결과가 같을 때만 정해졌다", () => {
		for (let days = 2; days <= 9; days++) {
			const period = periodOf(days);
			for (let day = 0; day <= days; day++) {
				for (const past of patterns(day)) {
					const done = past.filter((r) => r === "success").length;
					const decided = isSeasonSuccess(done, days) === isSeasonSuccess(done + days - day, days);
					expect(isResultDecided({ ...period, results: resultsOf(period, past) }), `${days}일 ${past}`).toBe(decided);
				}
			}
		}
	});
});
