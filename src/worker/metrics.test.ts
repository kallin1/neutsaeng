import { describe, expect, it, vi } from "vitest";
import { aiCostUsd, recordAiCall, recordRequest, recordShare, routeLabel, statusClass } from "./metrics.ts";

function fakeEnv() {
	const writeDataPoint = vi.fn();
	return {
		env: {
			EVENTS: { writeDataPoint } as unknown as AnalyticsEngineDataset,
			CF_VERSION_METADATA: { id: "ver-123", tag: "", timestamp: "2026-12-24T00:00:00Z" },
		},
		writeDataPoint,
	};
}

describe("routeLabel", () => {
	it("공유 링크 ID 는 지운다", () => {
		expect(routeLabel("/s/AbC123xyz")).toBe("/s/:id");
		expect(routeLabel("/api/share/AbC123xyz")).toBe("/api/share/:id");
		expect(routeLabel("/api/share/AbC123xyz/view")).toBe("/api/share/:id/view");
		expect(routeLabel("/api/share")).toBe("/api/share");
	});

	it("아는 API·로그인 경로는 그대로", () => {
		expect(routeLabel("/api/home")).toBe("/api/home");
		expect(routeLabel("/api/check")).toBe("/api/check");
		expect(routeLabel("/api/bets/mine")).toBe("/api/bets/mine");
		expect(routeLabel("/api/friends")).toBe("/api/friends");
		expect(routeLabel("/api/reveals")).toBe("/api/reveals");
		expect(routeLabel("/api/health/cron")).toBe("/api/health/cron");
		expect(routeLabel("/auth/kakao/callback")).toBe("/auth/kakao/callback");
		expect(routeLabel("/auth/google")).toBe("/auth/google");
		expect(routeLabel("/auth/join")).toBe("/auth/join");
	});

	it("모르는 경로는 묶어서 칸 값 종류가 늘지 않게 한다", () => {
		expect(routeLabel("/api/zzz/123")).toBe("/api/other");
		expect(routeLabel("/auth/evil")).toBe("/auth/other");
		expect(routeLabel("/api/dev/judge")).toBe("/api/other");
		expect(routeLabel("/wp-admin")).toBe("other");
	});

	it("프론트 화면 경로는 그대로", () => {
		expect(routeLabel("/home")).toBe("/home");
		expect(routeLabel("/join")).toBe("/join");
		expect(routeLabel("/card/result")).toBe("/card/result");
	});
});

describe("이벤트 쓰기", () => {
	it("요청: 경로·메서드·상태 묶음·버전, 소요 ms·상태 코드", () => {
		const { env, writeDataPoint } = fakeEnv();
		recordRequest(env, { pathname: "/s/secret", method: "GET", status: 503, ms: 12 });
		expect(writeDataPoint).toHaveBeenCalledWith({
			indexes: ["req"],
			blobs: ["/s/:id", "GET", "5xx", "ver-123"],
			doubles: [12, 503],
		});
	});

	it("AI 호출: 용도·결과·모델과 토큰·비용", () => {
		const { env, writeDataPoint } = fakeEnv();
		recordAiCall(env, "realtime", "m", {
			outcome: "ok",
			ms: 1500,
			usage: { inputTokens: 1_000_000, cachedTokens: 0, outputTokens: 0 },
		});
		expect(writeDataPoint).toHaveBeenCalledWith({
			indexes: ["ai"],
			blobs: ["realtime", "ok", "m", "ver-123"],
			doubles: [1500, 1_000_000, 0, 0, 0.1],
		});
	});

	it("공유: 빈 칸을 채워 버전이 항상 blob4 에 온다", () => {
		const { env, writeDataPoint } = fakeEnv();
		recordShare(env, "view");
		expect(writeDataPoint.mock.calls[0]![0].blobs).toEqual(["view", "", "", "ver-123"]);
	});

	it("바인딩이 없거나 쓰기가 실패해도 던지지 않는다", () => {
		expect(() => recordShare({}, "view")).not.toThrow();
		const env = {
			EVENTS: {
				writeDataPoint: () => {
					throw new Error("x");
				},
			} as unknown as AnalyticsEngineDataset,
		};
		expect(() => recordShare(env, "view")).not.toThrow();
	});
});

describe("aiCostUsd", () => {
	it("캐시 토큰은 할인 단가, 나머지 입력은 일반 단가, 출력은 출력 단가", () => {
		// 비캐시 200 × 0.10 + 캐시 800 × 0.01 + 출력 100 × 0.50 = 20 + 8 + 50 = 78 (/1e6)
		expect(aiCostUsd({ inputTokens: 1000, cachedTokens: 800, outputTokens: 100 })).toBeCloseTo(78 / 1e6, 12);
	});
});

it("statusClass", () => {
	expect(statusClass(200)).toBe("2xx");
	expect(statusClass(404)).toBe("4xx");
	expect(statusClass(500)).toBe("5xx");
});
