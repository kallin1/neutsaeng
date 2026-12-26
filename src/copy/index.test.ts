import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FALLBACK_COPIES, pickFallback } from "./fallback.ts";
import {
	commonCopy,
	fromPregen,
	generatePregenCopies,
	generateRealtimeCopy,
	type CopyContext,
	type CopyDeps,
	type RealtimeCopyInput,
} from "./index.ts";
import { COPY_MODEL, MODERATION_MODEL, OPENAI_RESPONSES_URL, REALTIME_REASONING_EFFORT, REALTIME_TEMPERATURE, REALTIME_TIMEOUT_MS } from "./openai.ts";

const context: CopyContext = {
	goal: "매일 기타 연습 20분",
	progress: { dayIndex: 3, joinedDays: 10, successDays: 2, streak: 2 },
	bets: { success: 5, fail: 3, bettorNames: ["가람", "나래"] },
};
const realtime: RealtimeCopyInput = {
	...context,
	kind: "praise",
	note: "손가락 아픔",
	checkedAt: Date.UTC(2026, 11, 24, 12),
};
const spare = { text: "미리 만든 칭찬", meme: { memeId: "m1", top: "위", bottom: "아래" } };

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

// 말투는 무작위로 고르므로 테스트에서는 주접(hype)으로 고정한다
beforeEach(() => {
	vi.spyOn(Math, "random").mockReturnValue(0.99);
});
afterEach(() => {
	vi.restoreAllMocks();
});

describe("generateRealtimeCopy", () => {
	it("AI 문구가 검사를 통과하면 그대로 쓴다", async () => {
		const deps = depsWith(aiResponse(praiseJson));
		const out = await generateRealtimeCopy({ ...realtime, style: "note" }, deps);
		expect(out).toEqual({ copy: { kind: "praise", source: "ai", text: praiseJson.text, style: "note" }, aiCalls: 1 });
	});

	describe("칭찬 스타일", () => {
		const sentTone = (deps: ReturnType<typeof depsWith>) =>
			JSON.parse(JSON.parse(deps.fetch.mock.calls[0]![1]!.body as string).input.at(-1).content).tone;

		it("정해 둔 스타일에 맞는 말투로 프롬프트를 만들고 결과에 같은 스타일을 싣는다", async () => {
			for (const style of ["note", "meme"] as const) {
				const deps = depsWith(aiResponse(praiseJson));
				const out = await generateRealtimeCopy({ ...realtime, style }, deps);
				expect(["meme", "naruto"].includes(sentTone(deps))).toBe(style === "meme");
				expect(out.copy.style).toBe(style);
			}
		});

		it("정해 두지 않으면 서버가 고른 말투의 스타일이 결과에 들어간다", async () => {
			const deps = depsWith(aiResponse(praiseJson));
			const out = await generateRealtimeCopy(realtime, deps);
			expect(out.copy.style).toBe(["meme", "naruto"].includes(sentTone(deps)) ? "meme" : "note");
		});

		it("한 줄 기록이 없거나 돌려까기면 스타일이 없다", async () => {
			const noNote = await generateRealtimeCopy({ ...realtime, note: undefined, style: "meme" }, depsWith(aiResponse(praiseJson)));
			const roast = await generateRealtimeCopy({ ...context, kind: "roast", style: "meme" }, depsWith(aiResponse(roastJson)));
			expect(noNote.copy.style).toBeUndefined();
			expect(roast.copy.style).toBeUndefined();
		});

		it("AI 문구를 못 써 대체 문구가 나가면 스타일이 없다", async () => {
			const out = await generateRealtimeCopy({ ...realtime, style: "note", spare }, depsWith(new TypeError("network")));
			expect(out.copy).toMatchObject({ source: "spare", reason: "ai_error" });
			expect(out.copy.style).toBeUndefined();
		});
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
		expect(body.reasoning).toEqual({ effort: REALTIME_REASONING_EFFORT });
		expect(body.temperature).toBe(REALTIME_TEMPERATURE);
		expect(body.safety_identifier).toBeUndefined();
	});

	it("요청: safetyIdentifier 가 있으면 safety_identifier 로 보낸다", async () => {
		const deps = { ...depsWith(aiResponse(praiseJson)), safetyIdentifier: "abc123" };
		await generateRealtimeCopy(realtime, deps);
		const body = JSON.parse(deps.fetch.mock.calls[0]![1]!.body as string);
		expect(body.safety_identifier).toBe("abc123");
	});

	it("목록에 있는 짤은 붙이고, 없는 짤은 빼고 문구만 쓴다", async () => {
		const withMeme = { text: "좋아요", meme: { memeId: "m1", top: "위", bottom: "" } };
		const ok = await generateRealtimeCopy(realtime, depsWith(aiResponse(withMeme)));
		expect(ok.copy.meme).toEqual({ memeId: "m1", top: "위" });

		const unknown = { text: "좋아요", meme: { memeId: "없는짤", top: "위", bottom: "아래" } };
		const dropped = await generateRealtimeCopy({ ...realtime, style: "note" }, depsWith(aiResponse(unknown)));
		expect(dropped.copy).toEqual({ kind: "praise", source: "ai", text: "좋아요", style: "note" });
	});

	it("상한 초과(aiAllowed=false)면 부르지 않고 예비 문구", async () => {
		const deps = { ...depsWith(), aiAllowed: false };
		const out = await generateRealtimeCopy({ ...realtime, spare }, deps);
		expect(out).toEqual({ copy: { ...spare, kind: "praise", source: "spare", reason: "ai_off" }, aiCalls: 0 });
		expect(deps.fetch).not.toHaveBeenCalled();
	});

	it("입력에 한국어 혐오 은어가 있으면 부르지 않는다", async () => {
		const deps = depsWith();
		const out = await generateRealtimeCopy({ ...realtime, note: "틀딱 소리 듣기 싫어서 함" }, deps);
		expect(out.copy).toMatchObject({ source: "common", reason: "input_blocked" });
		expect(deps.fetch).not.toHaveBeenCalled();
	});

	it("한 줄 기록의 일반 욕설은 그대로 AI 에 넘긴다", async () => {
		const deps = depsWith(aiResponse({ text: "추위를 이긴 자, 오늘의 주인공", meme: null }));
		const out = await generateRealtimeCopy({ ...realtime, note: "아 씨 발 추워 ㅅㅂ" }, deps);
		expect(out.copy).toMatchObject({ source: "ai", text: "추위를 이긴 자, 오늘의 주인공" });
	});

	it("AI 가 욕을 따라 쓰면 그 문구는 버리고 대체한다", async () => {
		const deps = depsWith(aiResponse({ text: "ㅅㅂ 추운데 해냄", meme: null }));
		const out = await generateRealtimeCopy({ ...realtime, note: "아 씨 발 추워", spare }, deps);
		expect(out.copy).toMatchObject({ source: "spare", reason: "bad_output" });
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

	it("길이 상한은 말투마다 다르다(브로 80자, 나머지 60자)", async () => {
		const run = async (tone: "hype" | "bro" | "meme", length: number) =>
			(await generateRealtimeCopy({ ...realtime, tone }, depsWith(aiResponse({ text: "가".repeat(length), meme: null })))).copy.source;
		expect(await run("bro", 80)).toBe("ai");
		expect(await run("bro", 81)).toBe("common");
		expect(await run("hype", 61)).toBe("common");
		expect(await run("meme", 61)).toBe("common");
	});

	it("나루토 말투는 길면 버리지 않고 말줄임표 없이 그대로 끊는다", async () => {
		const out = await generateRealtimeCopy({ ...realtime, tone: "naruto" }, depsWith(aiResponse({ text: "가".repeat(120), meme: null })));
		expect(out.copy).toMatchObject({ source: "ai", text: "가".repeat(80), style: "meme" });
	});

	it("문자 화면 짤은 말풍선 두 개가 다 있을 때만 쓴다", async () => {
		const run = async (meme: unknown) =>
			(await generateRealtimeCopy({ ...context, kind: "roast", tone: "chat" }, depsWith(aiResponse({ text: "기타가 보낸 문자예요", meme })))).copy;
		const chat = { memeId: "chat-no-reply", top: "24시간째 연락 없네", bottom: "잘 살아" };
		expect(await run(chat)).toMatchObject({ source: "ai", meme: chat });
		expect(await run(null)).toMatchObject({ source: "common", reason: "bad_output" });
		expect(await run({ ...chat, bottom: "" })).toMatchObject({ source: "common" });
		expect(await run({ ...chat, memeId: "m1" })).toMatchObject({ source: "common" });
		expect(await run({ ...chat, memeId: "praise-cry" })).toMatchObject({ source: "common" });
	});

	it("너무 길거나 금칙어가 있거나 형식이 틀리면 bad_output", async () => {
		const long = await generateRealtimeCopy(realtime, depsWith(aiResponse({ text: "가".repeat(81), meme: null })));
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

describe("generatePregenCopies", () => {
	it("요청: 시간이 넉넉하니 추론 강도를 낮추지 않는다", async () => {
		const deps = depsWith(aiResponse({ praise: praiseJson, roast: roastJson }));
		await generatePregenCopies(context, deps);
		const body = JSON.parse(deps.fetch.mock.calls[0]![1]!.body as string);
		expect(body.reasoning).toBeUndefined();
		// 추론과 함께 보내면 400 으로 거절된다
		expect(body.temperature).toBeUndefined();
	});

	it("AI 1번으로 그날의 칭찬과 돌려까기를 함께 받는다", async () => {
		const deps = depsWith(aiResponse({ praise: praiseJson, roast: roastJson }));
		const out = await generatePregenCopies(context, deps);
		expect(out).toEqual({ ok: true, praise: { text: praiseJson.text }, roast: { text: roastJson.text }, aiCalls: 1 });
		expect(deps.fetch).toHaveBeenCalledTimes(1);
	});

	it("실패하면 재시도하지 않고 실패를 돌려준다(다음 실행에서 다시)", async () => {
		const deps = depsWith(new TypeError("network"), aiResponse({ praise: praiseJson, roast: roastJson }));
		const out = await generatePregenCopies(context, deps);
		expect(out).toEqual({ ok: false, reason: "ai_error", aiCalls: 1 });
		expect(deps.fetch).toHaveBeenCalledTimes(1);
	});

	it("둘 중 하나라도 검사에 걸리거나 빠지면 bad_output", async () => {
		const missingRoast = await generatePregenCopies(context, depsWith(aiResponse({ praise: praiseJson, roast: null })));
		expect(missingRoast).toEqual({ ok: false, reason: "bad_output", aiCalls: 1 });
		const longRoast = await generatePregenCopies(
			context,
			depsWith(aiResponse({ praise: praiseJson, roast: { text: "가".repeat(81), meme: null } })),
		);
		expect(longRoast).toMatchObject({ ok: false, reason: "bad_output" });
	});

	it("검사 결과가 없으면 쓰지 않는다", async () => {
		const out = await generatePregenCopies(context, depsWith(aiResponse({ praise: praiseJson, roast: roastJson }, null)));
		expect(out).toMatchObject({ ok: false, reason: "bad_output" });
	});

	it("입력이 검사에 걸리면 input_blocked(호출하는 쪽은 재시도하지 않는다)", async () => {
		const flagged = { input: { flagged: true }, output: { flagged: false } };
		const out = await generatePregenCopies(context, depsWith(aiResponse({ praise: praiseJson, roast: roastJson }, flagged)));
		expect(out).toEqual({ ok: false, reason: "input_blocked", aiCalls: 1 });
	});

	it("상한 초과면 부르지 않는다", async () => {
		const deps = { ...depsWith(), aiAllowed: false };
		expect(await generatePregenCopies(context, deps)).toEqual({ ok: false, reason: "ai_off", aiCalls: 0 });
		expect(deps.fetch).not.toHaveBeenCalled();
	});

	it("친구 이름에 욕설이 있으면 부르지 않는다", async () => {
		const deps = depsWith();
		const bets = { success: 1, fail: 0, bettorNames: ["병신"] };
		expect(await generatePregenCopies({ ...context, bets }, deps)).toMatchObject({ ok: false, reason: "input_blocked" });
		expect(deps.fetch).not.toHaveBeenCalled();
	});
});

describe("조회 시점 생성", () => {
	it("실패 확정인데 사전 생성 문구가 없으면 돌려까기를 만든다", async () => {
		const deps = depsWith(aiResponse(roastJson));
		const out = await generateRealtimeCopy({ ...context, kind: "roast" }, deps);
		expect(out).toEqual({ copy: { kind: "roast", source: "ai", text: roastJson.text }, aiCalls: 1 });
		const body = JSON.parse(deps.fetch.mock.calls[0]![1]!.body as string);
		expect(body.input[0].content).toContain("실패 확정");
	});

	it("돌려까기 생성이 실패하면 공용 돌려까기", async () => {
		const out = await generateRealtimeCopy({ ...context, kind: "roast" }, depsWith(new TypeError("x")));
		expect(out.copy).toMatchObject({ kind: "roast", source: "common", reason: "ai_error" });
		expect(FALLBACK_COPIES.roast).toContain(out.copy.text);
	});
});

describe("공용·사전 생성 문구 감싸기", () => {
	it("commonCopy 는 공용 풀, fromPregen 은 출처 spare", () => {
		expect(commonCopy("praise", 0, "ai_off")).toMatchObject({ source: "common", reason: "ai_off" });
		expect(fromPregen("roast", { text: "미리 만든 문구" })).toEqual({ kind: "roast", source: "spare", text: "미리 만든 문구" });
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

describe("AI 호출 관찰(onCall)", () => {
	function withUsage(res: Response, usage: unknown): Promise<Response> {
		return res.json().then((body) => new Response(JSON.stringify({ ...(body as object), usage })));
	}

	it("성공한 호출의 결과와 토큰을 알린다(캐시 토큰 포함)", async () => {
		const res = await withUsage(aiResponse({ praise: praiseJson, roast: roastJson }), {
			input_tokens: 1200,
			input_tokens_details: { cached_tokens: 1000 },
			output_tokens: 80,
		});
		const onCall = vi.fn();
		await generatePregenCopies(context, { ...depsWith(res), onCall });
		expect(onCall).toHaveBeenCalledTimes(1);
		expect(onCall.mock.calls[0]![0]).toMatchObject({
			outcome: "ok",
			usage: { inputTokens: 1200, cachedTokens: 1000, outputTokens: 80 },
		});
		expect(onCall.mock.calls[0]![0].ms).toBeGreaterThanOrEqual(0);
	});

	it("검사에 걸린 응답도 본문을 받았으면 토큰을 알린다(비용은 생긴다)", async () => {
		const res = await withUsage(aiResponse(praiseJson, { input: { flagged: false }, output: { flagged: true } }), {
			input_tokens: 10,
			output_tokens: 5,
		});
		const onCall = vi.fn();
		await generateRealtimeCopy(realtime, { ...depsWith(res), onCall });
		expect(onCall.mock.calls[0]![0]).toMatchObject({
			outcome: "bad_output",
			usage: { inputTokens: 10, cachedTokens: 0, outputTokens: 5 },
		});
	});

	it("네트워크 오류는 토큰 없이 ai_error 로 알린다", async () => {
		const onCall = vi.fn();
		await generateRealtimeCopy(realtime, { ...depsWith(new TypeError("network")), onCall });
		expect(onCall.mock.calls[0]![0]).toEqual({ outcome: "ai_error", ms: expect.any(Number) });
	});

	it("AI 를 부르지 않으면(상한·키 없음·금칙어) 알리지 않는다", async () => {
		const onCall = vi.fn();
		await generateRealtimeCopy(realtime, { ...depsWith(), aiAllowed: false, onCall });
		expect(onCall).not.toHaveBeenCalled();
	});

	it("관찰 함수가 던져도 문구는 그대로 나온다", async () => {
		const deps = {
			...depsWith(aiResponse({ praise: praiseJson, roast: roastJson })),
			onCall: () => {
				throw new Error("측정 실패");
			},
		};
		const out = await generatePregenCopies(context, deps);
		expect(out.ok).toBe(true);
	});
});
