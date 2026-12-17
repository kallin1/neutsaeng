import { pickFallback } from "./fallback.ts";
import { isInputAllowed } from "./filter.ts";
import { callOpenAI, DAWN_TIMEOUT_MS, REALTIME_TIMEOUT_MS } from "./openai.ts";
import { DAWN_SCHEMA, parseCopyItem, REALTIME_SCHEMA } from "./output.ts";
import { buildDawnPrompt, buildRealtimePrompt } from "./prompt.ts";
import type {
	CopyDeps,
	CopyKind,
	CopyResult,
	CopyText,
	DawnCopyInput,
	DawnCopyResult,
	FallbackReason,
	MemeOption,
	RealtimeCopyInput,
	RealtimeCopyResult,
} from "./types.ts";

export type * from "./types.ts";
export { isDangerousGoal } from "./filter.ts";
export { resultComment } from "./result.ts";

/** 새벽 생성: 첫 호출 + 실패 시 재시도 1번 */
const DAWN_MAX_ATTEMPTS = 2;

/**
 * 새벽 일괄 생성(cron, 사람 1명). AI 1번 호출로 예비 칭찬과 (어제 실패면) 돌려까기를 함께 받는다.
 * 실패하면 1번만 재시도하고, 그래도 안 되면 공용 문구.
 */
export async function generateDawnCopies(input: DawnCopyInput, deps: CopyDeps): Promise<DawnCopyResult> {
	const seed = input.progress.dayIndex;
	const fallback = (reason: FallbackReason, aiCalls: number): DawnCopyResult => ({
		praiseSpare: common("praise", seed, reason),
		...(input.yesterdayFailed ? { roast: common("roast", seed, reason) } : {}),
		aiCalls,
	});

	if (!deps.aiAllowed) return fallback("ai_off", 0);
	if (!isInputAllowed(input.goal, ...(input.bets?.bettorNames ?? []))) return fallback("input_blocked", 0);

	const messages = buildDawnPrompt(input, deps.memes);
	let reason: FallbackReason = "ai_error";
	let aiCalls = 0;
	while (aiCalls < DAWN_MAX_ATTEMPTS) {
		aiCalls++;
		const res = await callOpenAI(messages, DAWN_SCHEMA, deps, DAWN_TIMEOUT_MS);
		if (!res.ok) {
			reason = res.reason;
			// 입력이 검사에 걸렸으면 다시 불러도 같다
			if (reason === "input_blocked") break;
			continue;
		}
		const parsed = parseDawn(res.json, input.yesterdayFailed, deps.memes);
		if (parsed) return { ...parsed, aiCalls };
		reason = "bad_output";
	}
	return fallback(reason, aiCalls);
}

/**
 * 체크할 때 실시간 칭찬. 5초 제한, 재시도 없음.
 * 실패하면 오늘 새벽 예비 문구, 없으면 공용 문구.
 */
export async function generateRealtimeCopy(input: RealtimeCopyInput, deps: CopyDeps): Promise<RealtimeCopyResult> {
	if (!deps.aiAllowed) return { copy: fallbackFor(input, "ai_off"), aiCalls: 0 };
	if (!isInputAllowed(input.goal, input.note, ...(input.bets?.bettorNames ?? []))) {
		return { copy: fallbackFor(input, "input_blocked"), aiCalls: 0 };
	}

	const res = await callOpenAI(buildRealtimePrompt(input, deps.memes), REALTIME_SCHEMA, deps, REALTIME_TIMEOUT_MS);
	if (!res.ok) return { copy: fallbackFor(input, res.reason), aiCalls: 1 };
	const item = parseCopyItem(res.json, deps.memes);
	if (!item) return { copy: fallbackFor(input, "bad_output"), aiCalls: 1 };
	return { copy: fromAi("praise", item), aiCalls: 1 };
}

function parseDawn(
	json: unknown,
	yesterdayFailed: boolean,
	memes?: readonly MemeOption[],
): Omit<DawnCopyResult, "aiCalls"> | undefined {
	if (typeof json !== "object" || json === null) return undefined;
	const { praise, roast } = json as Record<string, unknown>;
	const praiseItem = parseCopyItem(praise, memes);
	if (!praiseItem) return undefined;
	if (!yesterdayFailed) return { praiseSpare: fromAi("praise", praiseItem) };
	const roastItem = parseCopyItem(roast, memes);
	if (!roastItem) return undefined;
	return { praiseSpare: fromAi("praise", praiseItem), roast: fromAi("roast", roastItem) };
}

function fromAi(kind: CopyKind, item: CopyText): CopyResult {
	return { ...item, kind, source: "ai" };
}

/** 실시간 실패 시: 예비 문구가 있으면 그것, 없으면 공용 문구 */
function fallbackFor(input: RealtimeCopyInput, reason: FallbackReason): CopyResult {
	if (input.spare) return { ...input.spare, kind: "praise", source: "spare", reason };
	return common("praise", input.progress.dayIndex, reason);
}

function common(kind: CopyKind, seed: number, reason: FallbackReason): CopyResult {
	return { kind, text: pickFallback(kind, seed), source: "common", reason };
}
