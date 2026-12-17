import { afterEach, describe, expect, it, vi } from "vitest";
import { FALLBACK_COPIES, pickFallback } from "./fallback.ts";
import {
	generateDawnCopies,
	generateRealtimeCopy,
	type CopyContext,
	type CopyDeps,
	type RealtimeCopyInput,
} from "./index.ts";
import { COPY_MODEL, MODERATION_MODEL, OPENAI_RESPONSES_URL, REALTIME_TIMEOUT_MS } from "./openai.ts";

const context: CopyContext = {
	goal: "매일 기타 연습 20분",
	progress: { dayIndex: 3, joinedDays: 10, successDays: 2, streak: 2 },
	bets: { success: 5, fail: 3, bettorNames: ["가람", "나래"] },
};
const realtime: RealtimeCopyInput = { ...context, note: "손가락 아픔", checkedAt: Date.UTC(2026, 11, 24, 12) };
const spare = { text: "새벽에 만든 칭찬", meme: { memeId: "m1", top: "위", bottom: "아래" } };

type Moderation = { input?: unknown; output?: unknown };
const clean: Moderation = { input: { flagged: false }, output: { flagged: false } };

/** OpenAI Responses API 응답 흉내 */
/** moderation 이 null 이면 검사 결과가 없는 응답 */
function aiResponse(json: unknown, moderation: Moderation | null = clean, status = 200): Response {
	const body = {
		output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(json) }] }],
		...(moderation ? { moderation } : {}),
	};
	return new Response(JSON.stringify(body), { status });
}

function depsWith(...responses: (Response | Error)[]): CopyDeps & { fetch: ReturnType<typeof vi.fn> } {
	const fetch = vi.fn<typeof globalThis.fetch>();
	for (const r of responses) {
		if (r instanceof Error) fetch.mockRejectedValueOnce(r);
		else fetch.mockResolvedValueOnce(r);
	}
	return { fetch, apiKey: "test-key", aiAllowed: true, memes: [{ id: "m1", tags: ["칭찬"] }] };
}

const praiseJson = { text: "기타 신이 강림했다", meme: null };
const roastJson = { text: "어제는 기타가 쉬었대요", meme: null };

afterEach(() => {
	vi.useRealTimers();
});

describe("generateRealtimeCopy", () => {
	it("AI 문구가 검사를 통과하면 그대로 쓴다", async () => {
		const deps = depsWith(aiResponse(praiseJson));
		const out = await generateRealtimeCopy(realtime, deps);
		expect(out).toEqual({ copy: { kind: "praise", source: "ai", text: praiseJson.text }, aiCalls: 1 });
	});

	it("요청: 모델·검사 모델·키·제한 시간 신호를 넣는다", async () => {
		const deps = depsWith(aiResponse(praiseJson));
		await generateRealtimeCopy(realtime, deps);
		const [url, init] = deps.fetch.mock.calls[0]!;
		const body = JSON.parse(init!.body as string);
		expect(url).toBe(OPENAI_RESPONSES_URL);
		expect(body.model).toBe(COPY_MODEL);
		expect(body.moderation).toEqual({ model: MODERATION_MODEL });
		expect(body.text.format.type).toBe("json_schema");
		expect((init!.headers as Record<string, string>).authorization).toBe("Bearer test-key");
		expect(init!.signal).toBeInstanceOf(AbortSignal);
	});

	it("목록에 있는 짤은 붙이고, 없는 짤은 빼고 문구만 쓴다", async () => {
		const withMeme = { text: "좋아요", meme: { memeId: "m1", top: "위", bottom: "" } };
		const ok = await generateRealtimeCopy(realtime, depsWith(aiResponse(withMeme)));
		expect(ok.copy.meme).toEqual({ memeId: "m1", top: "위" });

		const unknown = { text: "좋아요", meme: { memeId: "없는짤", top: "위", bottom: "아래" } };
		const dropped = await generateRealtimeCopy(realtime, depsWith(aiResponse(unknown)));
		expect(dropped.copy).toEqual({ kind: "praise", source: "ai", text: "좋아요" });
	});

	it("상한 초과(aiAllowed=false)면 부르지 않고 예비 문구", async () => {
		const deps = { ...depsWith(), aiAllowed: false };
		const out = await generateRealtimeCopy({ ...realtime, spare }, deps);
		expect(out).toEqual({ copy: { ...spare, kind: "praise", source: "spare", reason: "ai_off" }, aiCalls: 0 });
		expect(deps.fetch).not.toHaveBeenCalled();
	});

	it("입력에 욕설이 있으면 부르지 않는다", async () => {
		const deps = depsWith();
		const out = await generateRealtimeCopy({ ...realtime, note: "아 씨 발 힘들다" }, deps);
		expect(out.copy).toMatchObject({ source: "common", reason: "input_blocked" });
		expect(deps.fetch).not.toHaveBeenCalled();
	});

	it("5초를 넘기면 재시도 없이 예비 문구", async () => {
		vi.useFakeTimers();
		const fetch = vi.fn<typeof globalThis.fetch>(
			(_url, init) =>
				new Promise((_resolve, reject) => {
					init!.signal!.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
				}),
		);
		const pending = generateRealtimeCopy({ ...realtime, spare }, { fetch, apiKey: "k", aiAllowed: true });
		await vi.advanceTimersByTimeAsync(REALTIME_TIMEOUT_MS);
		const out = await pending;
		expect(out).toMatchObject({ copy: { source: "spare", reason: "timeout" }, aiCalls: 1 });
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	it("HTTP 오류·네트워크 오류면 ai_error", async () => {
		const http = await generateRealtimeCopy(realtime, depsWith(aiResponse({}, clean, 500)));
		expect(http.copy).toMatchObject({ source: "common", reason: "ai_error" });
		const net = await generateRealtimeCopy(realtime, depsWith(new TypeError("network")));
		expect(net.copy.reason).toBe("ai_error");
	});

	it("검사 결과가 없거나 오류면 출력을 쓰지 않는다", async () => {
		const missing = await generateRealtimeCopy(realtime, depsWith(aiResponse(praiseJson, null)));
		expect(missing.copy.reason).toBe("bad_output");
		const errored = await generateRealtimeCopy(
			realtime,
			depsWith(aiResponse(praiseJson, { input: { flagged: false }, output: { type: "error", message: "x" } })),
		);
		expect(errored.copy.reason).toBe("bad_output");
	});

	it("입력이 검사에 걸리면 input_blocked, 출력이 걸리면 bad_output", async () => {
		const input = await generateRealtimeCopy(
			realtime,
			depsWith(aiResponse(praiseJson, { input: { flagged: true }, output: { flagged: false } })),
		);
		expect(input.copy.reason).toBe("input_blocked");
		const output = await generateRealtimeCopy(
			realtime,
			depsWith(aiResponse(praiseJson, { input: { flagged: false }, output: { flagged: true } })),
		);
		expect(output.copy.reason).toBe("bad_output");
	});

	it("60자를 넘거나 금칙어가 있거나 형식이 틀리면 bad_output", async () => {
		const long = await generateRealtimeCopy(realtime, depsWith(aiResponse({ text: "가".repeat(61), meme: null })));
		expect(long.copy.reason).toBe("bad_output");
		const banned = await generateRealtimeCopy(realtime, depsWith(aiResponse({ text: "상금 드려요", meme: null })));
		expect(banned.copy.reason).toBe("bad_output");
		const shape = await generateRealtimeCopy(realtime, depsWith(aiResponse({ wrong: true })));
		expect(shape.copy.reason).toBe("bad_output");
	});

	it("reason 등 결과에 사용자 입력이 새지 않는다(문구 본문 제외)", async () => {
		const out = await generateRealtimeCopy(realtime, depsWith(new TypeError("network")));
		const meta = JSON.stringify({ reason: out.copy.reason, source: out.copy.source });
		for (const s of [context.goal, "손가락 아픔", "가람"]) expect(meta).not.toContain(s);
	});
});

describe("generateDawnCopies", () => {
	it("어제 성공이면 예비 칭찬만, AI 1번", async () => {
		const deps = depsWith(aiResponse({ praise: praiseJson, roast: null }));
		const out = await generateDawnCopies({ ...context, yesterdayFailed: false }, deps);
		expect(out).toEqual({ praiseSpare: { kind: "praise", source: "ai", text: praiseJson.text }, aiCalls: 1 });
	});

	it("어제 실패면 같은 호출로 돌려까기도 받는다", async () => {
		const deps = depsWith(aiResponse({ praise: praiseJson, roast: roastJson }));
		const out = await generateDawnCopies({ ...context, yesterdayFailed: true }, deps);
		expect(out.roast).toEqual({ kind: "roast", source: "ai", text: roastJson.text });
		expect(deps.fetch).toHaveBeenCalledTimes(1);
	});

	it("실패하면 1번만 재시도한다", async () => {
		const deps = depsWith(new TypeError("network"), aiResponse({ praise: praiseJson, roast: null }));
		const out = await generateDawnCopies({ ...context, yesterdayFailed: false }, deps);
		expect(out.praiseSpare.source).toBe("ai");
		expect(out.aiCalls).toBe(2);
	});

	it("두 번 다 실패하면 공용 문구, 호출은 최대 2번", async () => {
		const deps = depsWith(new TypeError("a"), new TypeError("b"), aiResponse({ praise: praiseJson, roast: null }));
		const out = await generateDawnCopies({ ...context, yesterdayFailed: true }, deps);
		expect(out.praiseSpare).toMatchObject({ source: "common", reason: "ai_error" });
		expect(FALLBACK_COPIES.roast).toContain(out.roast?.text);
		expect(out.aiCalls).toBe(2);
		expect(deps.fetch).toHaveBeenCalledTimes(2);
	});

	it("돌려까기가 필요한데 빠지면 검사 탈락으로 보고 재시도", async () => {
		const deps = depsWith(
			aiResponse({ praise: praiseJson, roast: null }),
			aiResponse({ praise: praiseJson, roast: roastJson }),
		);
		const out = await generateDawnCopies({ ...context, yesterdayFailed: true }, deps);
		expect(out.roast?.source).toBe("ai");
		expect(out.aiCalls).toBe(2);
	});

	it("입력이 검사에 걸리면 재시도하지 않는다", async () => {
		const flagged = { input: { flagged: true }, output: { flagged: false } };
		const deps = depsWith(aiResponse({ praise: praiseJson, roast: null }, flagged));
		const out = await generateDawnCopies({ ...context, yesterdayFailed: false }, deps);
		expect(out).toMatchObject({ praiseSpare: { reason: "input_blocked" }, aiCalls: 1 });
	});

	it("상한 초과면 부르지 않는다", async () => {
		const deps = { ...depsWith(), aiAllowed: false };
		const out = await generateDawnCopies({ ...context, yesterdayFailed: true }, deps);
		expect(out).toMatchObject({ praiseSpare: { reason: "ai_off" }, roast: { reason: "ai_off" }, aiCalls: 0 });
		expect(deps.fetch).not.toHaveBeenCalled();
	});

	it("친구 이름에 욕설이 있으면 부르지 않는다", async () => {
		const deps = depsWith();
		const bets = { success: 1, fail: 0, bettorNames: ["병신"] };
		const out = await generateDawnCopies({ ...context, bets, yesterdayFailed: false }, deps);
		expect(out.praiseSpare.reason).toBe("input_blocked");
		expect(deps.fetch).not.toHaveBeenCalled();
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
