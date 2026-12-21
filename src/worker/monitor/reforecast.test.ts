import { describe, expect, it } from "vitest";
import { dailyGrowth, reforecast, scenarioOf } from "./reforecast.ts";

const days = (...ps: number[]) => ps.map((participants, i) => ({ judgeDate: `2026-12-${22 + i}`, participants }));

describe("scenarioOf", () => {
	it("경계값은 아래 시나리오", () => {
		expect(scenarioOf(1_000)).toBe("A");
		expect(scenarioOf(1_001)).toBe("B");
		expect(scenarioOf(10_000)).toBe("C");
		expect(scenarioOf(10_001)).toBe("D");
	});
});

describe("dailyGrowth", () => {
	it("최근 며칠의 평균 하루 증가 배율", () => {
		expect(dailyGrowth(days(1_000, 2_000, 4_000))).toBeCloseTo(2);
	});
	it("하루뿐이거나 0명이 끼면 계산하지 않는다", () => {
		expect(dailyGrowth(days(100))).toBeNull();
		expect(dailyGrowth(days(0, 100))).toBeNull();
	});
});

describe("reforecast", () => {
	it("증가 추세면 2일 안 6,000명 예상에 Paid 전환을 권한다", () => {
		const r = reforecast({ history: days(1_000, 2_000, 4_000), daysLeft: 5, aiCostYesterday: 1, aiSpentUsd: 2 });
		expect(r.scenario).toBe("B");
		expect(r.decisions.some((d) => d.startsWith("Workers Paid 전환"))).toBe(true);
	});

	it("남은 기간 예상 AI 비용이 예산 80% 를 넘으면 알린다", () => {
		// 1인당 $0.01 × 1,000명 × 남은 5일 = $50 + 쓴 $0
		const r = reforecast({ history: days(1_000), daysLeft: 5, aiCostYesterday: 10, aiSpentUsd: 0 });
		expect(r.aiProjectedTotalUsd).toBeCloseTo(50);
		expect(r.decisions.some((d) => d.startsWith("예산 증액"))).toBe(true);
	});

	it("평온하면 결정할 것이 없다", () => {
		const r = reforecast({ history: days(500, 500), daysLeft: 3, aiCostYesterday: 0.2, aiSpentUsd: 1 });
		expect(r.decisions).toEqual([]);
		expect(r.peakParticipants).toBe(500);
	});
});
