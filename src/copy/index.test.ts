import { describe, expect, it, vi } from "vitest";
import { FALLBACK_COPIES, pickFallback } from "./fallback.ts";
import { generateCopy, type CopyDeps, type CopyInput } from "./index.ts";

const input: CopyInput = { kind: "praise", goal: "하루 30분 운동", dayIndex: 3, streak: 2 };

function fakeDeps(): CopyDeps {
	return {
		fetch: vi.fn<typeof fetch>(async () => new Response("{}")),
		apiKey: "test-key",
		aiAllowed: true,
	};
}

describe("generateCopy", () => {
	it("지금은 대체 문구를 돌려주고 AI(fetch)를 부르지 않는다", async () => {
		const deps = fakeDeps();
		const out = await generateCopy(input, deps);
		expect(out.fallback).toBe(true);
		expect(FALLBACK_COPIES.praise).toContain(out.text);
		expect(deps.fetch).not.toHaveBeenCalled();
	});

	it("roast 는 돌려까기 풀에서 고른다", async () => {
		const out = await generateCopy({ ...input, kind: "roast" }, fakeDeps());
		expect(FALLBACK_COPIES.roast).toContain(out.text);
	});

	it("reason 에 사용자 입력을 넣지 않는다", async () => {
		const out = await generateCopy({ ...input, note: "비밀 기록" }, fakeDeps());
		expect(out.reason ?? "").not.toContain(input.goal);
		expect(out.reason ?? "").not.toContain("비밀 기록");
	});
});

describe("pickFallback", () => {
	it("같은 seed 면 같은 문구", () => {
		expect(pickFallback("praise", 5)).toBe(pickFallback("praise", 5));
	});

	it("음수·소수 seed 도 풀 안에서 고른다", () => {
		expect(FALLBACK_COPIES.roast).toContain(pickFallback("roast", -3.7));
	});
});
