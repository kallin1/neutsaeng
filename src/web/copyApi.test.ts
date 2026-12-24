import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { withinWait } from "./copyApi.ts";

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
