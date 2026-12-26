import { describe, expect, it } from "vitest";
import { isSeasonSuccess, seasonPassDays } from "./season.ts";

describe("isSeasonSuccess", () => {
	it.each([
		[1, 1],
		[2, 1],
		[5, 3],
		[6, 3],
		[9, 5],
		[10, 5],
	])("%i일 참여면 %i일부터 50%% 이상", (joined, pass) => {
		expect(isSeasonSuccess(pass, joined)).toBe(true);
		expect(isSeasonSuccess(pass - 1, joined)).toBe(false);
		expect(isSeasonSuccess(joined, joined)).toBe(true);
	});

	it("참여 0일은 50% 미만", () => {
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
