import { describe, expect, it } from "vitest";
import { flameOf } from "./flame.ts";

describe("flameOf", () => {
	it("7일 기준이면 시안 구간(0, 1~2, 3~4, 5~6, 7)과 같다", () => {
		expect([0, 1, 2, 3, 4, 5, 6, 7].map((n) => flameOf(n, 7).level)).toEqual([0, 1, 1, 2, 2, 3, 3, 4]);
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
