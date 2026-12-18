import { describe, expect, it } from "vitest";
import { isSeasonSuccess } from "./season.ts";

describe("isSeasonSuccess", () => {
	it("10일 중 9일 이상이면 성공, 8일이면 실패", () => {
		expect(isSeasonSuccess(10, 10)).toBe(true);
		expect(isSeasonSuccess(9, 10)).toBe(true);
		expect(isSeasonSuccess(8, 10)).toBe(false);
	});

	it("3일 참여면 하루 빠져도 성공", () => {
		expect(isSeasonSuccess(2, 3)).toBe(true);
		expect(isSeasonSuccess(1, 3)).toBe(false);
	});

	it("1~2일 참여면 전부 해야 성공", () => {
		expect(isSeasonSuccess(2, 2)).toBe(true);
		expect(isSeasonSuccess(1, 2)).toBe(false);
		expect(isSeasonSuccess(1, 1)).toBe(true);
		expect(isSeasonSuccess(0, 1)).toBe(false);
	});

	it("참여 0일은 실패", () => {
		expect(isSeasonSuccess(0, 0)).toBe(false);
	});
});
