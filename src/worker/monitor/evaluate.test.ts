import { describe, expect, it } from "vitest";
import { aiCap, aiFailures, checkFailures, frontendErrors, httpErrors, monitorQuery, workerQuota } from "./evaluate.ts";
import type { AiStats, RequestStats } from "./queries.ts";

const req = (over: Partial<RequestStats>): RequestStats => ({
	total: 0,
	errors5xx: 0,
	errorsByRoute: [],
	check5xx: 0,
	...over,
});
const ai = (over: Partial<AiStats>): AiStats => ({
	calls: 0,
	failures: 0,
	byOutcome: {},
	byPurpose: {},
	costUsd: 0,
	realtimeAvgMs: null,
	...over,
});

describe("알림 3 체크 저장 실패", () => {
	it("3건부터 울린다", () => {
		expect(checkFailures(req({ check5xx: 2 })).firing).toBe(false);
		expect(checkFailures(req({ check5xx: 3 })).firing).toBe(true);
	});
});

describe("알림 4 5xx", () => {
	it("요청이 50건 미만이면 비율이 높아도 울리지 않는다(오탐 방지)", () => {
		expect(httpErrors(req({ total: 49, errors5xx: 10 })).firing).toBe(false);
	});

	it("50건 이상이고 1% 초과면 울리고, 1% 딱이면 안 울린다", () => {
		expect(httpErrors(req({ total: 100, errors5xx: 1 })).firing).toBe(false);
		expect(httpErrors(req({ total: 100, errors5xx: 2 })).firing).toBe(true);
	});

	it("경로별 5xx 를 보여준다", () => {
		const a = httpErrors(req({ total: 100, errors5xx: 3, errorsByRoute: [{ route: "/api/copy", n: 3 }] }));
		expect(a.detail.join("\n")).toContain("/api/copy 3");
	});
});

describe("알림 5 AI 실패", () => {
	it("20회 이상이고 5% 초과면 울린다", () => {
		expect(aiFailures(ai({ calls: 19, failures: 19 })).firing).toBe(false);
		expect(aiFailures(ai({ calls: 20, failures: 1 })).firing).toBe(false);
		expect(aiFailures(ai({ calls: 20, failures: 2 })).firing).toBe(true);
	});
});

describe("알림 6 AI 상한", () => {
	it("상한의 80% 부터 울리고, 상한 0(끔)이면 판단하지 않는다", () => {
		expect(aiCap(7_999, 10_000).firing).toBe(false);
		expect(aiCap(8_000, 10_000).firing).toBe(true);
		expect(aiCap(5, 0).firing).toBe(false);
	});
});

describe("알림 7 Worker 한도", () => {
	it("18시 전에는 80% 이상일 때만 울린다", () => {
		expect(workerQuota({ usedNow: 79_999, usedBy18: null }).firing).toBe(false);
		expect(workerQuota({ usedNow: 80_000, usedBy18: null }).firing).toBe(true);
	});

	it("18시까지 20% 이상이면 18시 뒤 내내 울린다(지금 사용량이 낮아도)", () => {
		expect(workerQuota({ usedNow: 30_000, usedBy18: 19_999 }).firing).toBe(false);
		expect(workerQuota({ usedNow: 30_000, usedBy18: 20_000 }).firing).toBe(true);
	});
});

describe("알림 10 프론트 오류", () => {
	it("50건부터", () => {
		expect(frontendErrors(49).firing).toBe(false);
		expect(frontendErrors(50).firing).toBe(true);
	});
});

it("감시 조회 실패는 오류가 있을 때만 울린다", () => {
	expect(monitorQuery(null).firing).toBe(false);
	expect(monitorQuery("boom").firing).toBe(true);
});
