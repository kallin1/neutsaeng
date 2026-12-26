import { describe, expect, it } from "vitest";
import { flameOf } from "./flame.ts";

describe("flameOf", () => {
	it("7일 기준이면 시안 구간(0, 1~2, 3~4, 5~6, 7)과 같다", () => {
		expect([0, 1, 2, 3, 4, 5, 6, 7].map((n) => flameOf(n, 7).level)).toEqual([0, 1, 1, 2, 2, 3, 3, 4]);
	});

	it("참여 기간이 며칠이든 하루 성공할 때마다 불꽃이 커지고, 전부 성공하면 가장 크다", () => {
		const drawn = { 0: 0, 1: 29, 2: 43, 3: 56, 4: 66 };
		for (let joined = 1; joined <= 9; joined++) {
			const heights = Array.from({ length: joined + 1 }, (_, n) => {
				const { level, scale } = flameOf(n, joined);
				return drawn[level] * scale;
			});
			for (let n = 1; n <= joined; n++) expect(heights[n]).toBeGreaterThan(heights[n - 1]!);
			expect(heights[joined]).toBeCloseTo(66);
		}
	});

	it("6일 참여면 성공할 때마다 문구가 바뀐다", () => {
		expect(new Set([0, 1, 2, 3, 4, 5, 6].map((n) => flameOf(n, 6).copy)).size).toBe(7);
		expect(flameOf(5, 6).copy).toContain("직전");
	});

	it("참여 기간이 며칠이든 올클리어 문구는 전부 성공했을 때만, 첫 문구는 0일일 때만 나온다", () => {
		for (let joined = 1; joined <= 9; joined++) {
			for (let n = 0; n <= joined; n++) {
				const { copy } = flameOf(n, joined);
				expect(copy.includes("올클리어")).toBe(n === joined);
				expect(copy.includes("아직 불씨가")).toBe(n === 0);
			}
		}
	});

	it("배지는 성공 비율, 전부 성공이면 올클리어", () => {
		expect(flameOf(0, 6).badge).toBe("0% 타오르는 중");
		expect(flameOf(3, 6)).toMatchObject({ percent: 50, badge: "50% 타오르는 중" });
		expect(flameOf(6, 6)).toMatchObject({ level: 4, percent: 100, badge: "100% 올클리어!" });
	});

	it("시즌이 끝나면 진행 중 표현을 쓰지 않는다", () => {
		for (const n of [0, 1, 3, 5, 6]) {
			const { badge, copy } = flameOf(n, 6, true);
			expect(badge + copy).not.toMatch(/중|직전|켜볼까/);
		}
		expect(flameOf(3, 6, true)).toMatchObject({ level: 2, percent: 50, badge: "50% 달성" });
		expect(flameOf(6, 6, true)).toMatchObject({ level: 4, badge: "100% 올클리어!" });
	});

	it("참여 1일이면 성공하는 순간 올클리어", () => {
		expect(flameOf(1, 1).level).toBe(4);
	});

	it("범위를 벗어난 값은 잘라 쓴다", () => {
		expect(flameOf(9, 6).percent).toBe(100);
		expect(flameOf(-1, 0)).toMatchObject({ level: 0, percent: 0 });
	});
});
