import { describe, expect, it, vi } from "vitest";
import { handleClientError, parseReport } from "./client-error.ts";

describe("parseReport", () => {
	it("오류 이름·파일 위치·화면 경로만 남긴다", () => {
		expect(
			parseReport({
				route: "/home",
				name: "TypeError",
				where: "https://neutsaeng.example/assets/index-Ab12.js?v=1:1:2345",
				message: "목표: 매일 운동",
			}),
		).toEqual({ route: "/home", name: "TypeError", where: "index-Ab12.js:1:2345" });
	});

	it("공유 링크 ID 같은 경로 값은 지운다", () => {
		expect(parseReport({ route: "/s/secretid", name: "Error", where: "" })?.route).toBe("/s/:id");
	});

	it("모양이 이상한 값은 정해 둔 값으로 바꾼다", () => {
		expect(parseReport({ route: 1, name: "홍길동", where: "<script>" })).toEqual({
			route: "other",
			name: "Unknown",
			where: "unknown",
		});
	});

	it("객체가 아니면 버린다", () => {
		expect(parseReport("x")).toBeNull();
		expect(parseReport(null)).toBeNull();
	});
});

describe("handleClientError", () => {
	function env() {
		const writeDataPoint = vi.fn();
		return { env: { EVENTS: { writeDataPoint } } as never, writeDataPoint };
	}

	it("항상 204 를 돌려주고 프론트 오류 이벤트를 쓴다", async () => {
		const { env: e, writeDataPoint } = env();
		const res = await handleClientError(
			new Request("https://x/api/client-error", { method: "POST", body: JSON.stringify({ route: "/home", name: "Error" }) }),
			e,
		);
		expect(res.status).toBe(204);
		expect(writeDataPoint.mock.calls[0]![0]).toMatchObject({ indexes: ["fe"], blobs: ["/home", "Error", "unknown", ""] });
	});

	it("JSON 이 아니거나 너무 크면 쓰지 않는다", async () => {
		const { env: e, writeDataPoint } = env();
		await handleClientError(new Request("https://x", { method: "POST", body: "nope" }), e);
		await handleClientError(new Request("https://x", { method: "POST", body: JSON.stringify({ name: "x".repeat(5000) }) }), e);
		expect(writeDataPoint).not.toHaveBeenCalled();
	});
});
