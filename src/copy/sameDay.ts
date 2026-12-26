import type { CopyText } from "./types.ts";

/**
 * 돌려까기는 다음 날 보는 것을 기준으로 써서 그날을 "어제"라고 부른다.
 * 그날 바로 실패를 남긴 사람에게는 "오늘"로 바꿔 보여준다(AI 를 더 부르지 않고 사전 생성 문구를 쓰려고).
 */

/** 받침이 없는 "어제"에 붙는 조사 → 받침이 있는 "오늘"에 붙는 조사 */
const PARTICLES: Record<string, string> = { 는: "은", 가: "이", 를: "을", 와: "과", 랑: "이랑", 라: "이라", 야: "이야", 였: "이었", 예: "이에" };

const swap = (text: string): string =>
	text.replace(/어젠/g, "오늘은").replace(/어제([는가를와랑라야였예])?/g, (_, p?: string) => `오늘${p ? PARTICLES[p] : ""}`);

/** 바꿀 수 없으면 null: "오늘"과 "어제"를 견주는 문구는 바꾸면 말이 안 되고, 어젯밤은 바꿀 말이 없다 */
function canSwap(all: string): boolean {
	if (all.includes("어젯")) return false;
	return !(/어제|어젠/.test(all) && all.includes("오늘"));
}

export function sameDayText(text: string): string | null {
	return canSwap(text) ? swap(text) : null;
}

/** 짤 글자까지 한 장으로 본다 */
export function sameDayCopy<T extends CopyText>(copy: T): T | null {
	const { text, meme } = copy;
	if (!canSwap([text, meme?.top, meme?.bottom].join(" "))) return null;
	return {
		...copy,
		text: swap(text),
		...(meme
			? { meme: { ...meme, ...(meme.top ? { top: swap(meme.top) } : {}), ...(meme.bottom ? { bottom: swap(meme.bottom) } : {}) } }
			: {}),
	};
}
