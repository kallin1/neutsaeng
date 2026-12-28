import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pickFallback } from "./fallback.ts";
import { fallbackSeed, type CopyContext, type CopyDeps, type CopyResult, type PregenCopyResult } from "./index.ts";
import {
	confirmedProgressOf,
	copyLogFields,
	isPregenTarget,
	nextPregenState,
	pickPregenTargets,
	planCopy,
	PREGEN_BATCH_SIZE,
	PREGEN_INITIAL,
	PREGEN_MAX_ATTEMPTS,
	pregenBatchLimit,
	progressOf,
	resolveCopy,
	tallyPregen,
	type CopyRequest,
	type PregenCandidate,
} from "./plan.ts";

const TODAY = "2026-12-24";

function candidate(over: Partial<PregenCandidate> = {}): PregenCandidate {
	return {
		userId: "u1",
		startDate: "2026-12-22",
		endDate: "2026-12-31",
		lastSeenDate: TODAY,
		checkedToday: false,
		pregen: PREGEN_INITIAL,
		...over,
	};
}

const context: CopyContext = {
	goal: "매일 기타 연습 20분",
	progress: { dayIndex: 3, joinedDays: 10, successDays: 2, streak: 2 },
};
const pregenPraise = { text: "미리 만든 칭찬" };
const stored: CopyResult = { kind: "praise", text: "보여준 문구", source: "ai" };

function aiDeps(text = "새 칭찬"): CopyDeps & { fetch: ReturnType<typeof vi.fn> } {
	const body = {
		output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ text, meme: null }) }] }],
		moderation: { input: { flagged: false }, output: { flagged: false } },
	};
	return {
		fetch: vi.fn(async () => new Response(JSON.stringify(body))),
		apiKey: "test",
		aiAllowed: true,
	};
}

// 말투는 무작위로 고르므로 테스트에서는 주접(hype)으로 고정한다
beforeEach(() => {
	vi.spyOn(Math, "random").mockReturnValue(0.99);
});
afterEach(() => {
	vi.restoreAllMocks();
});

describe("progressOf", () => {
	it("등록한 날이 1일째, 참여 일수는 시작~끝 포함", () => {
		const goal = { startDate: "2026-12-22", endDate: "2026-12-31" };
		expect(progressOf(goal, "2026-12-22", { successDays: 0, streak: 0 })).toEqual({
			dayIndex: 1,
			joinedDays: 10,
			successDays: 0,
			streak: 0,
		});
		expect(progressOf(goal, "2026-12-31", { successDays: 8, streak: 3 }).dayIndex).toBe(10);
	});

	it("12/31 에 등록하면 참여 1일", () => {
		const goal = { startDate: "2026-12-31", endDate: "2026-12-31" };
		expect(progressOf(goal, "2026-12-31", { successDays: 0, streak: 0 })).toMatchObject({ dayIndex: 1, joinedDays: 1 });
	});
});

describe("confirmedProgressOf", () => {
	const j = (judgeDate: string, success: boolean) => ({ judgeDate, success });

	it("전날까지 성공 일수와 전날부터 거꾸로 이어진 연속 성공", () => {
		const rows = [j("2026-12-22", true), j("2026-12-23", false), j("2026-12-24", true), j("2026-12-25", true)];
		expect(confirmedProgressOf(rows, "2026-12-26")).toEqual({ successDays: 3, streak: 2 });
		expect(confirmedProgressOf(rows, "2026-12-24")).toEqual({ successDays: 1, streak: 0 });
	});

	it("그날과 그 뒤 판정은 세지 않고, 빠진 날이 있으면 연속이 끊긴다", () => {
		expect(confirmedProgressOf([j("2026-12-24", true)], "2026-12-24")).toEqual({ successDays: 0, streak: 0 });
		expect(confirmedProgressOf([j("2026-12-22", true)], "2026-12-24")).toEqual({ successDays: 1, streak: 0 });
		expect(confirmedProgressOf([], "2026-12-22")).toEqual({ successDays: 0, streak: 0 });
	});
});

describe("하루 AI 상한", () => {
	it("사전 생성 인원은 실행 1회 상한과 남은 호출 수 중 작은 값", () => {
		expect(pregenBatchLimit({ used: 0, cap: 3000, enabled: true })).toBe(PREGEN_BATCH_SIZE);
		expect(pregenBatchLimit({ used: 2995, cap: 3000, enabled: true })).toBe(5);
		expect(pregenBatchLimit({ used: 3100, cap: 3000, enabled: true })).toBe(0);
		expect(pregenBatchLimit({ used: 0, cap: 3000, enabled: false })).toBe(0);
	});
});

describe("사전 생성 대상", () => {
	it("참여 중·미체크·최근 접속·문구 없음이면 대상", () => {
		expect(isPregenTarget(candidate(), TODAY)).toBe(true);
	});

	it("참여 기간 밖이면 아님", () => {
		expect(isPregenTarget(candidate({ startDate: "2026-12-25" }), TODAY)).toBe(false);
		expect(isPregenTarget(candidate({ endDate: "2026-12-23" }), TODAY)).toBe(false);
		expect(isPregenTarget(candidate({ startDate: TODAY }), TODAY)).toBe(true);
		expect(isPregenTarget(candidate({ endDate: TODAY }), TODAY)).toBe(true);
	});

	it("오늘 이미 체크했으면 아님", () => {
		expect(isPregenTarget(candidate({ checkedToday: true }), TODAY)).toBe(false);
	});

	it("마지막 접속이 그제까지면 대상, 그 전이거나 기록이 없으면 아님", () => {
		expect(isPregenTarget(candidate({ lastSeenDate: "2026-12-22" }), TODAY)).toBe(true);
		expect(isPregenTarget(candidate({ lastSeenDate: "2026-12-21" }), TODAY)).toBe(false);
		expect(isPregenTarget(candidate({ lastSeenDate: null }), TODAY)).toBe(false);
	});

	it("이미 만들었거나 입력 검사에 걸렸으면 아님", () => {
		expect(isPregenTarget(candidate({ pregen: { status: "done", attempts: 1 } }), TODAY)).toBe(false);
		expect(isPregenTarget(candidate({ pregen: { status: "blocked", attempts: 0 } }), TODAY)).toBe(false);
	});

	it("실패는 재시도 상한 전까지만 다시 고른다", () => {
		const failed = (attempts: number) => candidate({ pregen: { status: "failed", attempts } });
		expect(isPregenTarget(failed(PREGEN_MAX_ATTEMPTS - 1), TODAY)).toBe(true);
		expect(isPregenTarget(failed(PREGEN_MAX_ATTEMPTS), TODAY)).toBe(false);
	});

	it("최근 접속순, 같은 날이면 시도가 적은 사람 먼저, limit 명까지", () => {
		const list = [
			candidate({ userId: "old", lastSeenDate: "2026-12-22" }),
			candidate({ userId: "retry", pregen: { status: "failed", attempts: 1 } }),
			candidate({ userId: "fresh" }),
			candidate({ userId: "gone", lastSeenDate: "2026-12-01" }),
			candidate({ userId: "mid", lastSeenDate: "2026-12-23" }),
		];
		expect(pickPregenTargets(list, TODAY).map((c) => c.userId)).toEqual(["fresh", "retry", "mid", "old"]);
		expect(pickPregenTargets(list, TODAY, 2).map((c) => c.userId)).toEqual(["fresh", "retry"]);
		expect(pickPregenTargets(list, TODAY, 0)).toEqual([]);
	});
});

describe("nextPregenState", () => {
	const ok: PregenCopyResult = { ok: true, praise: { text: "a" }, roast: { text: "b" }, aiCalls: 1 };
	const fail = (reason: "timeout" | "ai_error" | "bad_output" | "input_blocked" | "ai_off"): PregenCopyResult => ({
		ok: false,
		reason,
		aiCalls: reason === "input_blocked" || reason === "ai_off" ? 0 : 1,
	});

	it("성공하면 done", () => {
		expect(nextPregenState(PREGEN_INITIAL, ok)).toEqual({ status: "done", attempts: 1 });
	});

	it("호출 실패는 failed 로 시도 횟수 +1", () => {
		expect(nextPregenState({ status: "failed", attempts: 1 }, fail("timeout"))).toEqual({ status: "failed", attempts: 2 });
		expect(nextPregenState(PREGEN_INITIAL, fail("bad_output"))).toEqual({ status: "failed", attempts: 1 });
	});

	it("입력 검사 탈락은 다시 고르지 않는다", () => {
		expect(nextPregenState(PREGEN_INITIAL, fail("input_blocked"))).toEqual({ status: "blocked", attempts: 0 });
	});

	it("상한·키 없음으로 안 불렀으면 그대로", () => {
		const prev = { status: "failed" as const, attempts: 1 };
		expect(nextPregenState(prev, fail("ai_off"))).toEqual(prev);
	});

	it("지표로 합친다", () => {
		const m = tallyPregen([ok, ok, fail("timeout"), fail("bad_output"), fail("input_blocked"), fail("ai_off")]);
		expect(m).toEqual({
			processed: 6,
			succeeded: 2,
			failed: 2,
			blocked: 1,
			skipped: 1,
			timeout: 1,
			aiError: 0,
			badOutput: 1,
			aiCalls: 4,
		});
		expect(tallyPregen([ok], m).succeeded).toBe(3);
	});
});

describe("planCopy", () => {
	const praise = (over: Partial<CopyRequest> = {}): CopyRequest => ({ kind: "praise", context, ...over });

	it("저장된 문구가 있으면 무조건 그것(재생성 금지)", () => {
		expect(planCopy(praise({ stored, note: "기록", pregen: pregenPraise }))).toEqual({ action: "stored", copy: stored });
	});

	it("한 줄 기록을 쓴 성공자는 재생성, 사전 생성 칭찬을 대체 문구로", () => {
		const plan = planCopy(praise({ note: " 손가락 아픔 ", checkedAt: 1, pregen: pregenPraise }));
		expect(plan).toEqual({
			action: "generate",
			input: { ...context, kind: "praise", note: "손가락 아픔", checkedAt: 1, spare: pregenPraise },
		});
	});

	it("한 줄 기록 없이 성공했으면 사전 생성 칭찬 그대로", () => {
		expect(planCopy(praise({ pregen: pregenPraise }))).toEqual({
			action: "pregen",
			copy: { ...pregenPraise, kind: "praise", source: "spare" },
		});
		expect(planCopy(praise({ note: "   ", pregen: pregenPraise })).action).toBe("pregen");
	});

	it("실패 확정이면 사전 생성 돌려까기 그대로", () => {
		const plan = planCopy({ kind: "roast", context, pregen: { text: "미리 만든 돌려까기" } });
		expect(plan).toEqual({ action: "pregen", copy: { text: "미리 만든 돌려까기", kind: "roast", source: "spare" } });
	});

	it("사전 생성 문구가 없으면 조회 시점 생성(돌려까기엔 체크 시각을 넣지 않는다)", () => {
		expect(planCopy(praise({ checkedAt: 5 }))).toEqual({
			action: "generate",
			input: { ...context, kind: "praise", checkedAt: 5 },
		});
		expect(planCopy({ kind: "roast", context, checkedAt: 5 })).toEqual({
			action: "generate",
			input: { ...context, kind: "roast" },
		});
	});
});

describe("resolveCopy", () => {
	it("저장된 문구는 AI 를 안 부르고 다시 저장하지 않는다", async () => {
		const deps = aiDeps();
		expect(await resolveCopy({ kind: "praise", context, stored }, deps)).toEqual({
			copy: stored,
			aiCalls: 0,
			shouldSave: false,
		});
		expect(deps.fetch).not.toHaveBeenCalled();
	});

	it("사전 생성 문구는 AI 를 안 부르고 저장한다", async () => {
		const deps = aiDeps();
		const r = await resolveCopy({ kind: "praise", context, pregen: pregenPraise }, deps);
		expect(r).toMatchObject({ aiCalls: 0, shouldSave: true, copy: { source: "spare", text: "미리 만든 칭찬" } });
		expect(deps.fetch).not.toHaveBeenCalled();
	});

	it("재생성은 AI 1번, 결과를 저장한다", async () => {
		const deps = aiDeps("기타 장인 등장");
		const r = await resolveCopy({ kind: "praise", context, note: "손가락 아픔", pregen: pregenPraise, praiseStyle: "note" }, deps);
		expect(r).toEqual({ copy: { text: "기타 장인 등장", kind: "praise", source: "ai", style: "note" }, aiCalls: 1, shouldSave: true });
		expect(deps.fetch).toHaveBeenCalledTimes(1);
	});

	it("재생성이 실패하면 사전 생성 문구로 대체하고 그것도 저장한다", async () => {
		const deps = { ...aiDeps(), fetch: vi.fn(async () => new Response("err", { status: 500 })) };
		const r = await resolveCopy({ kind: "praise", context, note: "손가락 아픔", pregen: pregenPraise }, deps);
		expect(r).toMatchObject({ aiCalls: 1, shouldSave: true, copy: { source: "spare", reason: "ai_error" } });
	});

	it("상한을 넘었고 사전 생성 문구도 없으면 공용 문구(AI 호출 없음)", async () => {
		const deps = { ...aiDeps(), aiAllowed: false };
		const r = await resolveCopy({ kind: "roast", context }, deps);
		expect(r).toMatchObject({ aiCalls: 0, shouldSave: true, copy: { kind: "roast", source: "common", reason: "ai_off" } });
		expect(deps.fetch).not.toHaveBeenCalled();
	});

	describe("그날 바로 보여주는 실패 문구의 짤 글자", () => {
		const sameDayWith = async (meme: { top: string; bottom: string }) => {
			const pregen = { text: "어제 온 문자.", meme: { memeId: "chat-no-reply", ...meme } };
			return (await resolveCopy({ kind: "roast", context, pregen, sameDay: true, fallbackSeed: 1 }, aiDeps())).copy;
		};

		it("바꾼 뒤 15자면 그대로 쓴다", async () => {
			const top = `오늘은 ${"가".repeat(11)}`;
			expect([...top]).toHaveLength(15);
			expect(await sameDayWith({ top: `어젠 ${"가".repeat(11)}`, bottom: "잘 살아" })).toMatchObject({
				source: "spare",
				text: "오늘 온 문자.",
				meme: { top, bottom: "잘 살아" },
			});
		});

		it.each(["top", "bottom"])("15자였다가 16자가 되면 짤 없는 공용 문구(%s)", async (side) => {
			const line = `어젠 ${"가".repeat(12)}`;
			expect([...line]).toHaveLength(15);
			const copy = await sameDayWith({ top: "문자", bottom: "잘 살아", [side]: line });
			expect(copy).toMatchObject({ source: "common", text: pickFallback("roast", 1, true) });
			expect(copy.meme).toBeUndefined();
		});
	});
});

describe("copyLogFields", () => {
	it("문구·사용자 입력 없이 출처와 이유만", () => {
		const fields = copyLogFields({ kind: "praise", text: "비밀 문구", source: "spare", reason: "timeout" }, 1);
		expect(fields).toEqual({ kind: "praise", source: "spare", reason: "timeout", style: null, hasMeme: false, aiCalls: 1 });
		expect(JSON.stringify(fields)).not.toContain("비밀 문구");
	});
});

describe("공용 문구 섞기", () => {
	it("사용자·판정일이 다르면 seed 가 달라 같은 날에도 문구가 섞인다", () => {
		const texts = new Set(
			Array.from({ length: 20 }, (_, i) => pickFallback("praise", fallbackSeed(`user-${i}`, "2026-12-24"))),
		);
		expect(texts.size).toBeGreaterThan(3);
		expect(fallbackSeed("u", "2026-12-24")).toBe(fallbackSeed("u", "2026-12-24"));
		expect(fallbackSeed("u", "2026-12-24")).not.toBe(fallbackSeed("u", "2026-12-25"));
	});

	it("AI 실패로 공용 문구가 나갈 때 넘긴 seed 로 고른다", async () => {
		const seed = fallbackSeed("u", "2026-12-24");
		const r = await resolveCopy({ kind: "roast", context, fallbackSeed: seed }, { ...aiDeps(), aiAllowed: false });
		expect(r.copy.text).toBe(pickFallback("roast", seed));
	});
});
