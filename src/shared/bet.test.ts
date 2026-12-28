import { describe, expect, it } from "vitest";
import { betLabel, betPhrase, type BetTerms, isBetOpen } from "./bet.ts";
import { addDays, SEASON_LAST_DAY } from "./day.ts";
import { type GoalPeriod, goalPeriodFrom } from "./goal.ts";
import type { DayResult } from "./home.ts";
import { isSeasonSuccess } from "./season.ts";

/** 12/31 까지 days 일 참여하는 기간 */
function periodOf(days: number): GoalPeriod {
	return goalPeriodFrom(addDays(SEASON_LAST_DAY, 1 - days))!;
}

/** 시작일부터 past 순서대로 지난 뒤의 오늘 */
function termsOf(period: GoalPeriod, past: DayResult[], today: "none" | "done" | "failed" = "none"): BetTerms {
	return {
		...period,
		today: addDays(period.startDate, past.length),
		results: Object.fromEntries(past.map((r, i) => [addDays(period.startDate, i), r])),
		todayDone: today === "done",
		todayFailed: today === "failed",
	};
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
	it("날짜 마감 없이 시즌 마지막 날까지 열려 있고, 시즌이 끝나면 닫힌다", () => {
		const period = periodOf(6); // 12/26~12/31, 4일 이상이면 성공
		const five: DayResult[] = ["success", "fail", "success", "fail", "success"];
		expect(isBetOpen(termsOf(period, five))).toBe(true);
		expect(isBetOpen({ ...termsOf(period, five), today: "2027-01-01" })).toBe(false);
	});

	it("참여 1일이면 닫혀 있다", () => {
		expect(isBetOpen(termsOf(periodOf(1), []))).toBe(false);
	});

	it("당일 실패를 남겨도 2/3가 아직 가능하면 열려 있고, 안 되면 닫힌다", () => {
		const period = periodOf(6);
		expect(isBetOpen(termsOf(period, ["success", "fail"], "failed"))).toBe(true);
		expect(isBetOpen(termsOf(period, ["fail", "fail"]))).toBe(true);
		expect(isBetOpen(termsOf(period, ["fail", "fail"], "failed"))).toBe(false);
	});

	it("닫히는 건 남은 날을 다 해도, 다 안 해도 결과가 같을 때뿐이다", () => {
		for (let days = 2; days <= 9; days++) {
			const period = periodOf(days);
			for (let day = 0; day < days; day++) {
				for (const past of patterns(day)) {
					for (const today of ["none", "done", "failed"] as const) {
						const done = past.filter((r) => r === "success").length + (today === "done" ? 1 : 0);
						const left = days - day - (today === "none" ? 0 : 1);
						const undecided = isSeasonSuccess(done, days) !== isSeasonSuccess(done + left, days);
						expect(isBetOpen(termsOf(period, past, today)), `${days}일 ${past} ${today}`).toBe(undecided);
					}
				}
			}
		}
	});
});
