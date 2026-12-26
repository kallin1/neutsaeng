import { describe, expect, it } from "vitest";
import type { SeasonResult } from "../shared/result.ts";
import { correctBetsText, supportersLine } from "./result.ts";

function seasonResult(success: boolean, betCounts: SeasonResult["betCounts"], supporterNames: string[] = []): SeasonResult {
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
		supporterNames,
	};
}

describe("correctBetsText", () => {
	it("50% 이상이고 그쪽에 건 친구가 있으면 적중 수", () => {
		expect(correctBetsText(seasonResult(true, { success: 3, fail: 1 }))).toBe("50% 이상에 건 친구 3명 적중");
	});

	it("50% 이상에 건 친구가 없으면 없다", () => {
		expect(correctBetsText(seasonResult(true, { success: 0, fail: 2 }))).toBeNull();
	});

	it("50% 미만이면 미만에 건 친구가 있어도 없다", () => {
		expect(correctBetsText(seasonResult(false, { success: 1, fail: 2 }))).toBeNull();
	});
});

describe("supportersLine", () => {
	const text = (count: number, names: string[], success = true) => supportersLine(seasonResult(success, { success: count, fail: 1 }, names))?.text;

	it("이름을 늘어놓고 나머지는 외 N명", () => {
		expect(text(1, ["지훈"])).toBe("지훈 님이 맞혔어요");
		expect(text(3, ["지훈", "수아", "민호"])).toBe("지훈, 수아, 민호 님이 맞혔어요");
		expect(text(5, ["지훈", "수아", "민호"])).toBe("지훈, 수아, 민호 외 2명이 맞혔어요");
	});

	it("이름이 길면 한 줄에 들어갈 만큼만 보여 준다", () => {
		expect(text(3, ["가나다라마바사아자차", "카타파하가나다라마바", "민호"])).toBe("가나다라마바사아자차 외 2명이 맞혔어요");
	});

	it("50% 미만이면 믿어 준 친구로 부른다", () => {
		expect(text(1, ["지훈"], false)).toBe("지훈 님이 끝까지 믿어 줬어요");
		expect(text(5, ["지훈", "수아", "민호"], false)).toBe("지훈, 수아, 민호 외 2명이 끝까지 믿어 줬어요");
	});

	it("이름을 아는 친구가 없으면 없다", () => {
		expect(text(2, [])).toBeUndefined();
		expect(text(0, [], false)).toBeUndefined();
	});
});
