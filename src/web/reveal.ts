/**
 * 한 번 연 칭찬·돌려까기 카드는 새로고침해도 열린 채로 둔다(기기에만 저장).
 */
import type { CopyKind } from "./components/CopyCard.tsx";

const KEY = "ns_revealed";

/** 칭찬은 오늘, 돌려까기는 어제 것만 열리니 종류별 마지막 판정일 하나면 된다 */
type Revealed = Partial<Record<CopyKind, string>>;

export type KeyValueStore = Pick<Storage, "getItem" | "setItem">;

/** 사파리 개인 모드·인앱 브라우저는 localStorage 접근에서 예외를 던질 수 있다 */
export function deviceStore(): KeyValueStore | null {
	try {
		return window.localStorage;
	} catch {
		return null;
	}
}

function read(store: KeyValueStore): Revealed {
	try {
		const parsed: unknown = JSON.parse(store.getItem(KEY) ?? "{}");
		if (typeof parsed !== "object" || parsed === null) return {};
		const { praise, roast } = parsed as Record<string, unknown>;
		return {
			...(typeof praise === "string" && { praise }),
			...(typeof roast === "string" && { roast }),
		};
	} catch {
		return {};
	}
}

export function isRevealed(kind: CopyKind, judgeDate: string, store: KeyValueStore | null = deviceStore()): boolean {
	if (!store) return false;
	return read(store)[kind] === judgeDate;
}

export function markRevealed(kind: CopyKind, judgeDate: string, store: KeyValueStore | null = deviceStore()): void {
	if (!store) return;
	try {
		store.setItem(KEY, JSON.stringify({ ...read(store), [kind]: judgeDate }));
	} catch {
		// 저장 공간이 가득 차도 공개는 계속된다(다음에 한 번 더 흔들릴 뿐)
	}
}
