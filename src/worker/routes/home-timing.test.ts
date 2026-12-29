import { describe, expect, it, vi } from "vitest";
import { handleHomeTiming, parseHomeTiming } from "./home-timing.ts";

const VALID = { ms: 1200, session: "refreshed", requests: 4 };

describe("parseHomeTiming", () => {
	it("정해 둔 값만 남긴다", () => {
		expect(parseHomeTiming(JSON.stringify({ ...VALID, name: "홍길동" }))).toEqual(VALID);
	});

	it("범위를 벗어나거나 모양이 다르면 버린다", () => {
		for (const bad of [{ ms: 0 }, { ms: 60_001 }, { ms: 1.5 }, { ms: "1200" }, { requests: 51 }, { session: "x" }]) {
			expect(parseHomeTiming(JSON.stringify({ ...VALID, ...bad }))).toBeNull();
		}
		for (const text of ["", "nope", "null", JSON.stringify({ ...VALID, pad: "x".repeat(300) })]) expect(parseHomeTiming(text)).toBeNull();
	});
});

it("항상 204, 올바른 값만 이벤트로 쓴다", async () => {
	const writeDataPoint = vi.fn();
	const send = (body: string) =>
		handleHomeTiming(new Request("https://x/api/home-timing", { method: "POST", body }), { EVENTS: { writeDataPoint } } as never);
	expect((await send("nope")).status).toBe(204);
	expect(writeDataPoint).not.toHaveBeenCalled();
	expect((await send(JSON.stringify(VALID))).status).toBe(204);
	expect(writeDataPoint).toHaveBeenCalledWith({ indexes: ["perf"], blobs: ["/home", "refreshed", "", ""], doubles: [1200, 4] });
});
