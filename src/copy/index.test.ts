import { describe, expect, it, vi } from "vitest";
import { FALLBACK_COPIES, pickFallback } from "./fallback.ts";
import { generateDawnCopies, generateRealtimeCopy, type CopyDeps, type CopyContext } from "./index.ts";

const context: CopyContext = {
	goal: "하루 30분 운동",
	progress: { dayIndex: 3, joinedDays: 10, successDays: 2, streak: 2 },
	bets: { success: 5, fail: 3, bettorNames: ["수현", "태오"] },
};

function fakeDeps(): CopyDeps {
	return {
		fetch: vi.fn<typeof fetch>(async () => new Response("{}")),
		apiKey: "test-key",
		aiAllowed: true,
	};
}

/** 결과 어디에도 사용자 입력이 새지 않았는지(reason 은 로그에 남는다) */
function expectNoUserInput(reason: string | undefined, ...inputs: string[]) {
	for (const s of inputs) expect(reason ?? "").not.toContain(s);
}

describe("generateDawnCopies", () => {
	it("어제 성공이면 예비 칭찬만 만든다", async () => {
		const deps = fakeDeps();
		const out = await generateDawnCopies({ ...context, yesterdayFailed: false }, deps);
		expect(out.praiseSpare.kind).toBe("praise");
		expect(out.roast).toBeUndefined();
		expect(deps.fetch).not.toHaveBeenCalled();
	});

	it("어제 실패면 돌려까기도 함께 만든다", async () => {
		const out = await generateDawnCopies({ ...context, yesterdayFailed: true }, fakeDeps());
		expect(out.roast?.kind).toBe("roast");
		expect(FALLBACK_COPIES.roast).toContain(out.roast?.text);
	});

	it("지금은 공용 문구이고 reason 에 사용자 입력이 없다", async () => {
		const out = await generateDawnCopies({ ...context, yesterdayFailed: true }, fakeDeps());
		expect(out.praiseSpare.source).toBe("common");
		expectNoUserInput(out.praiseSpare.reason, context.goal, "수현");
	});
});

describe("generateRealtimeCopy", () => {
	const input = { ...context, note: "비밀 기록", checkedAt: Date.UTC(2026, 11, 24, 12) };

	it("예비 문구가 있으면 그것을 쓴다(짤 포함)", async () => {
		const spare = { text: "새벽에 만든 칭찬", meme: { memeId: "m1", top: "위", bottom: "아래" } };
		const out = await generateRealtimeCopy({ ...input, spare }, fakeDeps());
		expect(out).toMatchObject({ kind: "praise", source: "spare", text: spare.text, meme: spare.meme });
	});

	it("예비 문구가 없으면 공용 문구", async () => {
		const deps = fakeDeps();
		const out = await generateRealtimeCopy(input, deps);
		expect(out.source).toBe("common");
		expect(FALLBACK_COPIES.praise).toContain(out.text);
		expect(deps.fetch).not.toHaveBeenCalled();
	});

	it("reason 에 사용자 입력을 넣지 않는다", async () => {
		const out = await generateRealtimeCopy(input, fakeDeps());
		expectNoUserInput(out.reason, context.goal, "비밀 기록", "수현", "태오");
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
