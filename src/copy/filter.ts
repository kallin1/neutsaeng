import { MAX_CAPTION_LENGTH, MAX_COPY_LENGTH } from "./prompt.ts";

/**
 * 자체 금칙어 검사. OpenAI 검사(moderation)와 함께 쓴다.
 * 띄어쓰기·기호로 피해 가는 걸 막으려고 한글·영문·숫자만 남기고 비교한다.
 * TODO: 목록은 개발하면서 채운다.
 */

/** 욕설·혐오 표현. 입력에 있으면 AI 를 부르지 않고, 출력에 있으면 쓰지 않는다. */
export const BLOCKED_WORDS: readonly string[] = ["씨발", "시발", "씨팔", "병신", "개새끼", "좆", "니미", "애미", "애비"];

/**
 * 서비스 문구에 쓰지 않는 말(AGENTS.md). 출력에만 검사한다.
 * "6일"은 AI 문구의 "연속 6일째" 같은 정상 표현까지 막으므로 여기서는 검사하지 않는다.
 */
export const SERVICE_BANNED_WORDS: readonly string[] = ["배당", "상금", "환급", "지각 입장", "시작 대기"];

/** 금칙어를 포함하지만 정상인 말. 검사 전에 지운다. */
const ALLOWED_WORDS: readonly string[] = ["시발점"];

/** 위험한 목표. 목표 등록 때 막고 도움 안내를 보여준다(등록 API 가 쓴다). */
export const DANGEROUS_GOAL_WORDS: readonly string[] = ["자해", "자살", "굶기", "굶어", "토하기", "먹토", "씹뱉"];

function normalize(s: string): string {
	let t = s.toLowerCase().replace(/[^0-9a-z가-힣]/g, "");
	for (const w of ALLOWED_WORDS) t = t.replaceAll(w, "");
	return t;
}

function containsAny(text: string, words: readonly string[]): boolean {
	const t = normalize(text);
	return words.some((w) => t.includes(normalize(w)));
}

/** 사용자 입력(목표, 한 줄 기록, 친구 이름)이 AI 에 보내도 되는지 */
export function isInputAllowed(...texts: readonly (string | undefined)[]): boolean {
	return texts.every((t) => t === undefined || !containsAny(t, BLOCKED_WORDS));
}

/** 목표가 위험한 목표인지 */
export function isDangerousGoal(goal: string): boolean {
	return containsAny(goal, DANGEROUS_GOAL_WORDS);
}

/** AI 가 만든 문구를 보여줘도 되는지 */
export function isCopyTextAllowed(text: string): boolean {
	const trimmed = text.trim();
	if (trimmed.length === 0 || [...trimmed].length > MAX_COPY_LENGTH) return false;
	return !containsAny(trimmed, BLOCKED_WORDS) && !containsAny(trimmed, SERVICE_BANNED_WORDS);
}

/** 짤 자막 한 줄(빈 줄 허용) */
export function isCaptionAllowed(caption: string): boolean {
	if ([...caption].length > MAX_CAPTION_LENGTH) return false;
	return !containsAny(caption, BLOCKED_WORDS) && !containsAny(caption, SERVICE_BANNED_WORDS);
}
