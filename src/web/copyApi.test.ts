import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COPY_WAIT_MS, fetchSettledCopy, SETTLE_WAIT_MS, withinWait } from "./copyApi.ts";

describe("withinWait", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it("시간 안에 오면 그 값", async () => {
		const p = withinWait(new Promise<string | null>((r) => setTimeout(() => r("문구"), 9_999)), 10_000);
		await vi.advanceTimersByTimeAsync(9_999);
		await expect(p).resolves.toBe("문구");
	});

	it("넘으면 null(공용 문구로)", async () => {
		const p = withinWait(new Promise<string | null>((r) => setTimeout(() => r("늦은 문구"), 10_001)), 10_000);
		await vi.advanceTimersByTimeAsync(10_000);
		await expect(p).resolves.toBeNull();
	});

	it("실패하면 null", async () => {
		await expect(withinWait(Promise.reject(new Error("x")), 10_000)).resolves.toBeNull();
	});
});

describe("fetchSettledCopy", () => {
	const praise = { kind: "praise", text: "칭찬", source: "ai" } as const;
	const settled = { kind: "praise", text: "정한 문구", source: "common" } as const;

	it("시간 안에 오면 settle 을 보내지 않는다", async () => {
		const post = vi.fn(async () => ({ copy: praise }));
		await expect(fetchSettledCopy({}, post)).resolves.toEqual(praise);
		expect(post).toHaveBeenCalledTimes(1);
		expect(post).toHaveBeenCalledWith({}, COPY_WAIT_MS);
	});

	it("늦거나 실패하면 settle 로 다시 물어 서버가 정한 문구를 쓴다", async () => {
		const post = vi.fn(async (body: Record<string, unknown>) => (body.settle ? { copy: settled } : null));
		await expect(fetchSettledCopy({ judgeDate: "2026-12-24" }, post)).resolves.toEqual(settled);
		expect(post).toHaveBeenLastCalledWith({ judgeDate: "2026-12-24", settle: true }, SETTLE_WAIT_MS);
	});

	it("settle 도 안 되면 null(기기의 공용 문구)", async () => {
		await expect(fetchSettledCopy({}, async () => null)).resolves.toBeNull();
	});
});
