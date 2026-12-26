import type { PromptMessage } from "./prompt.ts";
import type { AiTokenUsage, CopyDeps, FallbackReason } from "./types.ts";

export const OPENAI_RESPONSES_URL = "https://api.openai.com/v1/responses";
/** 문구 생성 모델 */
export const COPY_MODEL = "gpt-6-luna";
/** 생성 요청 안에서 입력·출력을 함께 검사하는 모델 */
export const MODERATION_MODEL = "omni-moderation-latest";

/** 실시간 문구 제한 시간(명세 P-7) */
export const REALTIME_TIMEOUT_MS = 5_000;
/** 사전 생성 제한 시간(제안값 — 사용자가 기다리지 않으므로 넉넉하게) */
export const PREGEN_TIMEOUT_MS = 20_000;
/**
 * 실시간 추론 강도. 기본 추론은 1.5~4.6초가 걸려 5초 제한에 자주 걸리고, none 은 1.2~1.6초로 안정적이다(실측).
 * 사전 생성은 시간이 넉넉하니 기본 추론을 쓴다.
 */
export const REALTIME_REASONING_EFFORT = "none";

/**
 * 실시간 문구의 temperature. 뻔한 표현으로 몰리지 않게 기본값(1)보다 조금 올린다. 0.7~1.6 을 실제로 뽑아 보고 골랐다.
 * 추론을 쓰는 요청에 1이 아닌 값을 넣으면 400 으로 거절되므로(실측) 사전 생성에는 넣지 않는다.
 */
export const REALTIME_TEMPERATURE = 1.3;

export interface CallOptions {
	timeoutMs: number;
	reasoningEffort?: string;
	temperature?: number;
}

export type CallResult = { ok: true; json: unknown } | { ok: false; reason: FallbackReason };

/**
 * OpenAI Responses API 를 1번 부른다. 재시도는 부르는 쪽이 정한다.
 * 검사 결과가 없거나 걸린 출력은 쓰지 않는다. 결과·소요 시간·토큰은 deps.onCall 로 알린다.
 */
export async function callOpenAI(
	messages: readonly PromptMessage[],
	schema: { name: string; schema: Record<string, unknown> },
	deps: CopyDeps,
	options: CallOptions,
): Promise<CallResult> {
	const startedAt = Date.now();
	const { result, body } = await callOnce(messages, schema, deps, options);
	if (deps.onCall) {
		const usage = readUsage(body);
		try {
			deps.onCall({
				outcome: result.ok ? "ok" : result.reason,
				ms: Date.now() - startedAt,
				...(usage ? { usage } : {}),
			});
		} catch {
			// 측정 실패가 문구 생성을 막지 않게 한다.
		}
	}
	return result;
}

async function callOnce(
	messages: readonly PromptMessage[],
	schema: { name: string; schema: Record<string, unknown> },
	deps: CopyDeps,
	{ timeoutMs, reasoningEffort, temperature }: CallOptions,
): Promise<{ result: CallResult; body: unknown }> {
	const result = (r: CallResult) => ({ result: r, body });
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	let body: unknown;
	try {
		const res = await deps.fetch(OPENAI_RESPONSES_URL, {
			method: "POST",
			headers: { "content-type": "application/json", authorization: `Bearer ${deps.apiKey}` },
			body: JSON.stringify({
				model: COPY_MODEL,
				input: messages,
				text: { format: { type: "json_schema", strict: true, ...schema } },
				moderation: { model: MODERATION_MODEL },
				store: false,
				...(deps.safetyIdentifier ? { safety_identifier: deps.safetyIdentifier } : {}),
				...(reasoningEffort ? { reasoning: { effort: reasoningEffort } } : {}),
				...(temperature === undefined ? {} : { temperature }),
			}),
			signal: controller.signal,
		});
		if (!res.ok) return result({ ok: false, reason: "ai_error" });
		body = await res.json();
	} catch {
		return result({ ok: false, reason: controller.signal.aborted ? "timeout" : "ai_error" });
	} finally {
		clearTimeout(timer);
	}

	const moderation = readModeration(body);
	if (moderation === "missing") return result({ ok: false, reason: "bad_output" });
	if (moderation.inputBlocked) return result({ ok: false, reason: "input_blocked" });
	if (moderation.outputFlagged) return result({ ok: false, reason: "bad_output" });

	const text = readOutputText(body);
	if (text === undefined) return result({ ok: false, reason: "bad_output" });
	try {
		return result({ ok: true, json: JSON.parse(text) });
	} catch {
		return result({ ok: false, reason: "bad_output" });
	}
}

/** 응답 본문의 usage(input_tokens, input_tokens_details.cached_tokens, output_tokens)를 읽는다. 없으면 undefined. */
export function readUsage(body: unknown): AiTokenUsage | undefined {
	if (!isRecord(body) || !isRecord(body.usage)) return undefined;
	const { input_tokens, output_tokens, input_tokens_details } = body.usage;
	if (typeof input_tokens !== "number" || typeof output_tokens !== "number") return undefined;
	const cached = isRecord(input_tokens_details) ? input_tokens_details.cached_tokens : undefined;
	return {
		inputTokens: input_tokens,
		cachedTokens: typeof cached === "number" ? Math.min(cached, input_tokens) : 0,
		outputTokens: output_tokens,
	};
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/**
 * 사용자 입력을 막는 검사 카테고리(혐오·괴롭힘·폭력·성적·자해). 하위 카테고리(예: hate/threatening)도 포함.
 * 일반 욕설은 여기에 걸리지 않아 통과한다. 불법 행위(illicit) 등 나머지는 입력에서 막지 않는다.
 */
export const INPUT_BLOCK_CATEGORIES: readonly string[] = ["hate", "harassment", "violence", "sexual", "self-harm"];

/**
 * 응답에 함께 온 검사 결과를 읽는다.
 * 공식 가이드 기준 경로: moderation.input / moderation.output (각각 { flagged, categories, ... }).
 * - inputBlocked: 입력이 INPUT_BLOCK_CATEGORIES 중 하나에 걸림. 카테고리가 없으면 flagged 로 판단(안전 쪽).
 * - outputFlagged: 출력이 어느 카테고리든 걸림(AI 문구는 엄격하게).
 * 한쪽이라도 결과가 없거나 오류(type: "error")면 "missing".
 */
export function readModeration(body: unknown): { inputBlocked: boolean; outputFlagged: boolean } | "missing" {
	if (!isRecord(body) || !isRecord(body.moderation)) return "missing";
	const input = resultOf(body.moderation.input);
	const output = resultOf(body.moderation.output);
	if (input === undefined || output === undefined) return "missing";
	return { inputBlocked: isInputBlocked(input), outputFlagged: output.flagged };
}

interface ModerationResult {
	flagged: boolean;
	categories?: Record<string, unknown>;
}

function resultOf(result: unknown): ModerationResult | undefined {
	if (!isRecord(result) || result.type === "error" || typeof result.flagged !== "boolean") return undefined;
	return { flagged: result.flagged, ...(isRecord(result.categories) ? { categories: result.categories } : {}) };
}

function isInputBlocked(r: ModerationResult): boolean {
	if (!r.flagged) return false;
	if (!r.categories) return true;
	return Object.entries(r.categories).some(
		([name, hit]) => hit === true && INPUT_BLOCK_CATEGORIES.some((c) => name === c || name.startsWith(`${c}/`)),
	);
}

/** 응답 본문에서 모델이 쓴 글(output[].content[] 의 output_text)을 꺼낸다. 거절(refusal)이면 undefined. */
export function readOutputText(body: unknown): string | undefined {
	if (!isRecord(body) || !Array.isArray(body.output)) return undefined;
	for (const item of body.output) {
		if (!isRecord(item) || item.type !== "message" || !Array.isArray(item.content)) continue;
		for (const part of item.content) {
			if (isRecord(part) && part.type === "output_text" && typeof part.text === "string") return part.text;
		}
	}
	return undefined;
}
