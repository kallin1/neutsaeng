import { DEFAULT_MAX_COPY_LENGTH } from "./limits.ts";
import { MAX_CAPTION_LENGTH } from "./prompt.ts";

/**
 * 자체 금칙어 검사. OpenAI 검사(moderation)와 함께 쓰는 1차 필터라, 애매하면 통과시키고(오탐 방지) 확실한 것만 막는다.
 *
 * 띄어쓰기로 피해 가는 것("씨 발")은 잡되, 두 단어 사이 경계에 우연히 생긴 것("출시 발표"의 '시발')은 통과시키려고
 * 공백 단위(토큰)로 나눠 본다.
 *  - 한 토큰 안에 있으면: 강한 욕은 막는다. 애매한 말은 토큰이 그 말로 시작하고 뒤가 조사·욕 접미어일 때만 막는다.
 *  - 여러 토큰에 걸치면: 강한 욕은 토큰 경계에서 시작하거나 끝날 때, 애매한 말은 양쪽 다 맞을 때만 막는다.
 * 자음만 쓴 욕(ㅅㅂ)은 따로 본다.
 *
 * 어디에 쓰나
 *  - 본인 기록(목표·한 줄 기록): 혐오·괴롭힘·폭력·성적·자해는 OpenAI 검사가 카테고리로 판단한다(openai.ts).
 *    여기서는 OpenAI 가 놓칠 수 있는 한국어 혐오 은어(HATE_SLANG)만 본다. 일반 욕설(ㅅㅂ, 시발)은 통과.
 *  - 친구 이름: AI 가 이름을 부를 수 있어 모든 욕을 막는다.
 *  - AI 문구 출력: 모든 욕·거친 말·서비스 금지어를 막는다.
 */

/** 강한 욕·혐오 표현. 다른 단어 안에 들어 있어도 잡는다. 친구 이름·AI 문구에서 막는다. */
export const BLOCKED_WORDS: readonly string[] = [
	"씨발",
	"씨팔",
	"씨빨",
	"씨바",
	"씹새",
	"씹창",
	"병신",
	"븅신",
	"개새끼",
	"개새기",
	"개색기",
	"개세끼",
	"좆",
	"니애미",
	"느금마",
	"엠창",
	"미친년",
	"미친놈",
	"썅",
	"쌍년",
	"쌍놈",
	"창녀",
	"걸레년",
];

/** 정상 단어 앞부분과 겹치는 욕. 그 말로 시작하는 토큰(뒤는 조사·욕 접미어)일 때만 잡는다. 친구 이름·AI 문구에서 막는다. */
export const AMBIGUOUS_WORDS: readonly string[] = ["시발", "니미", "애미", "애비", "지랄"];

/** 애매한 말 뒤에 붙으면 욕으로 보는 말(빈 문자열 = 그 말 단독) */
const AMBIGUOUS_SUFFIXES: readonly string[] = [
	"",
	"아",
	"야",
	"놈",
	"년",
	"새끼",
	"럴",
	"랄",
	"같은",
	"같네",
	"같다",
	"같아",
	"이",
	"가",
	"은",
	"는",
	"을",
	"를",
	"도",
	"만",
	"하네",
	"한다",
	"하지마",
];

/** 자음만 쓴 욕. 친구 이름·AI 문구에서 막는다. */
export const BLOCKED_JAMO: readonly string[] = ["ㅅㅂ", "ㅆㅂ", "ㅂㅅ", "ㅄ", "ㅈㄹ", "ㄱㅅㄲ", "ㅅㄲ", "ㅈ같"];

/**
 * 한국어 혐오 은어. OpenAI 검사가 놓칠 수 있어 본인 기록(목표·한 줄 기록)에서도 막는다.
 */
export const HATE_SLANG: readonly string[] = [
	"한남충",
	"김치녀",
	"된장녀",
	"꼴페미",
	"틀딱",
	"급식충",
	"맘충",
	"짱깨",
	"쪽바리",
	"전라디언",
	"개독",
];

/** 친구 이름엔 쓸 수 있지만 AI 문구엔 쓰지 않는 거친 말. 출력에만 검사. */
export const OUTPUT_ONLY_WORDS: readonly string[] = ["존나", "졸라", "ㅈㄴ", "닥쳐", "꺼져", "등신", "찐따", "멍청"];

/**
 * 서비스 문구에 쓰지 않는 말(AGENTS.md). 출력에만 검사한다.
 * "6일"은 AI 문구의 "연속 6일째" 같은 정상 표현까지 막으므로 여기서는 검사하지 않는다.
 */
export const SERVICE_BANNED_WORDS: readonly string[] = ["배당", "상금", "환급", "지각 입장", "시작 대기"];

/** 욕과 겹치지만 정상인 말. 검사 전에 지운다. */
const ALLOWED_WORDS: readonly string[] = ["시발점"];

/** 위험한 목표. 목표 등록 때 막고 도움 안내를 보여준다(등록 API 가 쓴다). 안전 쪽이라 다른 단어 안에 있어도 막는다. */
export const DANGEROUS_GOAL_WORDS: readonly string[] = ["자해", "자살", "굶기", "굶어", "토하기", "먹토", "씹뱉"];

/** 한글 음절·영문·숫자만 남긴다(소문자) */
function clean(s: string): string {
	return s.toLowerCase().replace(/[^0-9a-z가-힣]/g, "");
}

/** 한글 음절·자모·영문·숫자만 남긴다(소문자) */
function cleanKeepJamo(s: string): string {
	return s.toLowerCase().replace(/[^0-9a-z가-힣ㄱ-ㅎㅏ-ㅣ]/g, "");
}

/** 공백 단위로 나눠 정리한 토큰들(빈 토큰 제외) */
function tokensOf(text: string): string[] {
	let t = text.toLowerCase();
	for (const w of ALLOWED_WORDS) t = t.replaceAll(w, " ");
	return t
		.split(/\s+/)
		.map(clean)
		.filter((x) => x.length > 0);
}

/** 붙여 쓴 글자열과 각 토큰의 시작·끝 위치 */
function joinTokens(tokens: readonly string[]): { joined: string; starts: Set<number>; ends: Set<number> } {
	const starts = new Set<number>();
	const ends = new Set<number>();
	let pos = 0;
	for (const t of tokens) {
		starts.add(pos);
		pos += t.length;
		ends.add(pos);
	}
	return { joined: tokens.join(""), starts, ends };
}

/** joined 에서 word 가 나오는 모든 시작 위치 */
function indexesOf(joined: string, word: string): number[] {
	const out: number[] = [];
	for (let i = joined.indexOf(word); i !== -1; i = joined.indexOf(word, i + 1)) out.push(i);
	return out;
}

/** s~e 가 여러 토큰에 걸치는지 */
function spansTokens(starts: Set<number>, s: number, e: number): boolean {
	for (let i = s + 1; i < e; i++) if (starts.has(i)) return true;
	return false;
}

function hasStrongWord(text: string, words: readonly string[]): boolean {
	const { joined, starts, ends } = joinTokens(tokensOf(text));
	return words.some((w) =>
		indexesOf(joined, w).some((s) => {
			const e = s + w.length;
			return !spansTokens(starts, s, e) || starts.has(s) || ends.has(e);
		}),
	);
}

function hasAmbiguousWord(text: string): boolean {
	const tokens = tokensOf(text);
	const inToken = tokens.some((t) =>
		AMBIGUOUS_WORDS.some((w) => t.startsWith(w) && AMBIGUOUS_SUFFIXES.includes(t.slice(w.length))),
	);
	if (inToken) return true;
	const { joined, starts, ends } = joinTokens(tokens);
	return AMBIGUOUS_WORDS.some((w) =>
		indexesOf(joined, w).some((s) => {
			const e = s + w.length;
			return spansTokens(starts, s, e) && starts.has(s) && ends.has(e);
		}),
	);
}

function hasJamoWord(text: string, words: readonly string[]): boolean {
	const t = cleanKeepJamo(text);
	return words.some((w) => t.includes(w));
}

/** 다른 단어 안에 있어도 잡는 단순 포함 검사(서비스 금지어·위험 목표·출력 전용) */
function containsAny(text: string, words: readonly string[]): boolean {
	const t = cleanKeepJamo(text);
	return words.some((w) => t.includes(cleanKeepJamo(w)));
}

/** 욕·혐오 표현이 있는지(친구 이름·AI 문구용) */
export function hasProfanity(text: string): boolean {
	return (
		hasStrongWord(text, BLOCKED_WORDS) ||
		hasStrongWord(text, HATE_SLANG) ||
		hasAmbiguousWord(text) ||
		hasJamoWord(text, BLOCKED_JAMO)
	);
}

/**
 * 본인 기록(목표, 한 줄 기록)을 AI 에 보내도 되는지. 한국어 혐오 은어만 본다.
 * 혐오·괴롭힘·폭력·성적·자해는 생성 요청 안의 OpenAI 검사가 판단한다(걸리면 input_blocked).
 */
export function isInputAllowed(...texts: readonly (string | undefined)[]): boolean {
	return texts.every((t) => t === undefined || !hasStrongWord(t, HATE_SLANG));
}

/** 친구 표시 이름을 AI 에 보내도 되는지. AI 가 이름을 부를 수 있어 모든 욕을 막는다. */
export function isNameAllowed(...names: readonly string[]): boolean {
	return names.every((n) => !hasProfanity(n));
}

/** 목표가 위험한 목표인지 */
export function isDangerousGoal(goal: string): boolean {
	return containsAny(goal, DANGEROUS_GOAL_WORDS);
}

function isOutputClean(text: string): boolean {
	return !hasProfanity(text) && !containsAny(text, OUTPUT_ONLY_WORDS) && !containsAny(text, SERVICE_BANNED_WORDS);
}

/** 문구를 보여줘도 되는지. AI 문구는 말투별 상한(MAX_LENGTH_BY_TONE)을 넘긴다. */
export function isCopyTextAllowed(text: string, maxLength: number = DEFAULT_MAX_COPY_LENGTH): boolean {
	const trimmed = text.trim();
	if (trimmed.length === 0 || [...trimmed].length > maxLength) return false;
	return isOutputClean(trimmed);
}

/** 짤 자막 한 줄(빈 줄 허용) */
export function isCaptionAllowed(caption: string): boolean {
	if ([...caption].length > MAX_CAPTION_LENGTH) return false;
	return isOutputClean(caption);
}
