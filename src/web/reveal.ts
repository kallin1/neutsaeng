/**
 * 한 번 연 칭찬·돌려까기 카드를 기기에 남긴다. 계정에도 저장하지만(cards.ts saveCardOpened) 그 요청이 늦거나 실패해도
 * 이 기기에서는 연 카드로 보이게 한다.
 */
import type { CopyKind } from "./components/CopyCard.tsx";

const KEY = "ns_revealed";
/** 시즌 하루 한 장이라 종류마다 이만큼이면 넉넉하다 */
const MAX_DATES = 31;

/** 지난 카드도 이전 기록 보기에서 열 수 있어 종류마다 연 판정일을 모두 둔다 */
type Revealed = Record<CopyKind, string[]>;

export type KeyValueStore = Pick<Storage, "getItem" | "setItem">;

/** 사파리 개인 모드·인앱 브라우저는 localStorage 접근에서 예외를 던질 수 있다 */
export function deviceStore(): KeyValueStore | null {
	try {
		return window.localStorage;
	} catch {
		return null;
	}
}

/** 예전 형식은 종류마다 마지막으로 연 판정일 하나(문자열)였다 */
function datesOf(value: unknown): string[] {
	if (typeof value === "string") return [value];
	if (!Array.isArray(value)) return [];
	return value.filter((d): d is string => typeof d === "string");
}

function read(store: KeyValueStore): Revealed {
	try {
		const parsed: unknown = JSON.parse(store.getItem(KEY) ?? "{}");
		if (typeof parsed !== "object" || parsed === null) return { praise: [], roast: [] };
		const { praise, roast } = parsed as Record<string, unknown>;
		return { praise: datesOf(praise), roast: datesOf(roast) };
	} catch {
		return { praise: [], roast: [] };
	}
}

export function isRevealed(kind: CopyKind, judgeDate: string, store: KeyValueStore | null = deviceStore()): boolean {
	if (!store) return false;
	return read(store)[kind].includes(judgeDate);
}

export function markRevealed(kind: CopyKind, judgeDate: string, store: KeyValueStore | null = deviceStore()): void {
	if (!store) return;
	const revealed = read(store);
	if (revealed[kind].includes(judgeDate)) return;
	const dates = [...revealed[kind], judgeDate].sort().slice(-MAX_DATES);
	try {
		store.setItem(KEY, JSON.stringify({ ...revealed, [kind]: dates }));
	} catch {
		// 저장 공간이 가득 차도 공개는 계속된다(다음에 한 번 더 흔들릴 뿐)
	}
}
