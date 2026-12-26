import { describe, expect, it } from "vitest";
import { isSeasonSuccess, seasonPassDays } from "./season.ts";

describe("isSeasonSuccess", () => {
	it.each([
		[1, 1],
		[2, 2],
		[3, 2],
		[4, 3],
		[5, 4],
		[6, 4],
		[7, 5],
		[8, 6],
		[9, 6],
		[10, 7],
	])("%i일 참여면 %i일부터 2/3 이상", (joined, pass) => {
		expect(isSeasonSuccess(pass, joined)).toBe(true);
		expect(isSeasonSuccess(pass - 1, joined)).toBe(false);
		expect(isSeasonSuccess(joined, joined)).toBe(true);
	});

	it("참여 0일은 2/3 미만", () => {
		expect(isSeasonSuccess(0, 0)).toBe(false);
	});
});

describe("seasonPassDays", () => {
	it("판정이 갈리는 날 수와 같다", () => {
		for (let joined = 1; joined <= 10; joined++) {
			const first = Array.from({ length: joined + 1 }, (_, days) => days).find((days) => isSeasonSuccess(days, joined));
			expect(seasonPassDays(joined)).toBe(first);
		}
	});
});
