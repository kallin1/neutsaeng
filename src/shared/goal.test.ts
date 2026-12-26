import { describe, expect, it } from "vitest";
import { judgeDateOf } from "./day.ts";
import { editedGoalPeriodFrom, goalPeriodFrom } from "./goal.ts";

const kst = (s: string) => new Date(`${s}+09:00`);

describe("goalPeriodFrom", () => {
	it("10일 참여면 5일째에 베팅 마감", () => {
		expect(goalPeriodFrom("2026-12-22")).toEqual({
			startDate: "2026-12-22",
			endDate: "2026-12-31",
			joinedDays: 10,
			betDeadlineDate: "2026-12-26",
		});
	});

	it("홀수 일이면 절반을 내림한다: 9일 참여면 4일째", () => {
		expect(goalPeriodFrom("2026-12-23")).toMatchObject({ joinedDays: 9, betDeadlineDate: "2026-12-26" });
	});

	it("참여 2~3일이면 등록 당일에 마감", () => {
		expect(goalPeriodFrom("2026-12-29")).toMatchObject({ joinedDays: 3, betDeadlineDate: "2026-12-29" });
		expect(goalPeriodFrom("2026-12-30")).toMatchObject({ joinedDays: 2, betDeadlineDate: "2026-12-30" });
	});

	it("참여 1일이면 베팅과 목표 수정이 없다", () => {
		expect(goalPeriodFrom("2026-12-31")).toEqual({
			startDate: "2026-12-31",
			endDate: "2026-12-31",
			joinedDays: 1,
			betDeadlineDate: null,
		});
	});

	it("시즌이 끝난 뒤면 null", () => {
		expect(goalPeriodFrom("2027-01-01")).toBeNull();
	});

	it("등록 시각의 판정일 경계: 12/31 03:59:59 는 12/30 몫, 04:00:00 부터 12/31", () => {
		expect(goalPeriodFrom(judgeDateOf(kst("2026-12-31T03:59:59")))?.joinedDays).toBe(2);
		expect(goalPeriodFrom(judgeDateOf(kst("2026-12-31T04:00:00")))?.joinedDays).toBe(1);
	});

	it("1/1 03:59:59 까지는 12/31 로 등록, 04:00:00 부터는 시즌 종료", () => {
		expect(goalPeriodFrom(judgeDateOf(kst("2027-01-01T03:59:59")))?.joinedDays).toBe(1);
		expect(goalPeriodFrom(judgeDateOf(kst("2027-01-01T04:00:00")))).toBeNull();
	});
});

describe("editedGoalPeriodFrom", () => {
	it.each([
		// 고친 날, 등록 마감일, 고친 목표의 마감일
		["2026-12-26", "2026-12-28", "2026-12-28"],
		["2026-12-27", "2026-12-28", "2026-12-28"],
		["2026-12-28", "2026-12-29", "2026-12-29"],
		["2026-12-29", "2026-12-29", "2026-12-30"],
		["2026-12-30", "2026-12-30", "2026-12-31"],
		["2026-12-31", null, null],
	])("%s: 등록이면 %s, 고치면 %s 에 마감", (date, registered, edited) => {
		const period = goalPeriodFrom(date);
		expect(period?.betDeadlineDate).toBe(registered);
		expect(editedGoalPeriodFrom(date)).toEqual({ ...period, betDeadlineDate: edited });
	});

	it("시즌이 끝난 뒤면 null", () => {
		expect(editedGoalPeriodFrom("2027-01-01")).toBeNull();
	});

	it("고친 시각의 판정일 경계: 12/30 03:59:59 는 12/29 몫, 04:00:00 부터 12/30", () => {
		expect(editedGoalPeriodFrom(judgeDateOf(kst("2026-12-30T03:59:59")))?.betDeadlineDate).toBe("2026-12-30");
		expect(editedGoalPeriodFrom(judgeDateOf(kst("2026-12-30T04:00:00")))?.betDeadlineDate).toBe("2026-12-31");
	});
});
