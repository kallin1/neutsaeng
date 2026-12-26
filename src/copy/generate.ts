// 문구 생성 함수. plan.ts 가 index.ts 를 거치지 않고 여기서 가져가 순환 import 를 피한다.

import { pickFallback } from "./fallback.ts";
import { isInputAllowed, isNameAllowed } from "./filter.ts";
import { callOpenAI, PREGEN_TIMEOUT_MS, REALTIME_REASONING_EFFORT, REALTIME_TEMPERATURE, REALTIME_TIMEOUT_MS } from "./openai.ts";
import { parseCopyItem, PREGEN_SCHEMA, REALTIME_SCHEMA } from "./output.ts";
import { buildPregenPrompt, buildRealtimePrompt, pickTone, praiseStyleOf } from "./prompt.ts";
import type {
	CopyDeps,
	CopyKind,
	CopyResult,
	CopyText,
	FallbackReason,
	PregenCopyInput,
	PregenCopyResult,
	RealtimeCopyInput,
	RealtimeCopyResult,
} from "./types.ts";

/**
 * 사전 생성(cron, 사람 1명, 그날 하루분). AI 1번 호출로 칭찬과 돌려까기를 함께 받는다.
 * 재시도하지 않는다. 실패하면 { ok: false } — 호출하는 쪽이 다음 실행에서 다시 고른다(재시도 상한).
 */
export async function generatePregenCopies(input: PregenCopyInput, deps: CopyDeps): Promise<PregenCopyResult> {
	if (!deps.aiAllowed) return { ok: false, reason: "ai_off", aiCalls: 0 };
	if (!isInputAllowed(input.goal) || !isNameAllowed(...(input.bets?.bettorNames ?? []))) {
		return { ok: false, reason: "input_blocked", aiCalls: 0 };
	}

	// 말투마다 길이 상한이 달라 여기서 정해 프롬프트와 출력 검사에 같이 쓴다.
	const tones = {
		praise: pickTone("praise", Math.random, undefined, input.recent),
		roast: pickTone("roast", Math.random, undefined, input.recent),
	};
	const res = await callOpenAI(buildPregenPrompt(input, tones, deps.memes), PREGEN_SCHEMA, deps, {
		timeoutMs: PREGEN_TIMEOUT_MS,
	});
	if (!res.ok) return { ok: false, reason: res.reason, aiCalls: 1 };
	if (typeof res.json !== "object" || res.json === null) return { ok: false, reason: "bad_output", aiCalls: 1 };

	const { praise, roast } = res.json as Record<string, unknown>;
	const praiseItem = parseCopyItem(praise, "praise", tones.praise, deps.memes);
	const roastItem = parseCopyItem(roast, "roast", tones.roast, deps.memes);
	if (!praiseItem || !roastItem) return { ok: false, reason: "bad_output", aiCalls: 1 };
	return { ok: true, praise: praiseItem, roast: roastItem, aiCalls: 1 };
}

/**
 * 실시간 생성. 5초 제한, 재시도 없음. 실패하면 사전 생성 문구(spare), 없으면 공용 문구.
 * - 재생성: 한 줄 기록을 쓴 성공자, 체크 직후 (kind praise, note, checkedAt, spare)
 * - 조회 시점 생성: 사전 생성 문구가 없을 때 (kind praise 또는 roast)
 * 한 줄 기록 없이 성공했거나 실패했는데 사전 생성 문구가 있으면, 이 함수를 부르지 않고 그 문구를 쓴다.
 */
export async function generateRealtimeCopy(input: RealtimeCopyInput, deps: CopyDeps): Promise<RealtimeCopyResult> {
	if (!deps.aiAllowed) return { copy: fallbackFor(input, "ai_off"), aiCalls: 0 };
	if (!isInputAllowed(input.goal, input.note) || !isNameAllowed(...(input.bets?.bettorNames ?? []))) {
		return { copy: fallbackFor(input, "input_blocked"), aiCalls: 0 };
	}

	// 말투를 여기서 정해 프롬프트·출력 검사에 쓰고, 스타일은 결과에도 싣는다(무엇으로 만들었는지 저장해 확인할 수 있게).
	const tone = input.tone ?? pickTone(input.kind, Math.random, input.kind === "praise" ? input.style : undefined, input.recent);
	const style = praiseStyleOf(input, tone);
	const res = await callOpenAI(buildRealtimePrompt(input, tone, deps.memes), REALTIME_SCHEMA, deps, {
		timeoutMs: REALTIME_TIMEOUT_MS,
		reasoningEffort: REALTIME_REASONING_EFFORT,
		temperature: REALTIME_TEMPERATURE,
	});
	if (!res.ok) return { copy: fallbackFor(input, res.reason), aiCalls: 1 };
	const item = parseCopyItem(res.json, input.kind, tone, deps.memes);
	if (!item) return { copy: fallbackFor(input, "bad_output"), aiCalls: 1 };
	return { copy: { ...item, kind: input.kind, source: "ai", ...(style ? { style } : {}) }, aiCalls: 1 };
}

/** 실시간 실패 시: 사전 생성 문구가 있으면 그것, 없으면 공용 문구 */
function fallbackFor(input: RealtimeCopyInput, reason: FallbackReason): CopyResult {
	if (input.spare) return { ...input.spare, kind: input.kind, source: "spare", reason };
	return commonCopy(input.kind, input.fallbackSeed ?? input.progress.dayIndex, reason);
}

/** 공용 문구 */
export function commonCopy(kind: CopyKind, seed: number, reason: FallbackReason): CopyResult {
	return { kind, text: pickFallback(kind, seed), source: "common", reason };
}

/** 사전 생성 문구를 그대로 보여줄 때 CopyResult 로 감싼다(출처 spare). */
export function fromPregen(kind: CopyKind, text: CopyText): CopyResult {
	return { ...text, kind, source: "spare" };
}
