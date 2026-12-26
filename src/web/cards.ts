/**
 * 받은 카드 목록 API 클라이언트. GET /api/cards — 저장된 카드, 어제 돌려까기가 아직 없으면 그 판정일.
 */
import type { CardsView } from "../shared/cards.ts";
import type { CopyKind } from "./components/CopyCard.tsx";
import type { CopyView } from "./copyApi.ts";
import { markRevealed } from "./reveal.ts";
import { apiFetch } from "./session.ts";

export type CardsResult = { ok: true; view: CardsView } | { ok: false; error: string };

export async function fetchCards(): Promise<CardsResult> {
	try {
		const res = await apiFetch("/api/cards");
		const body = (await res.json()) as Partial<CardsView> & { error?: string };
		if (res.ok && body.today) return { ok: true, view: body as CardsView };
		return { ok: false, error: body.error ?? "server" };
	} catch {
		return { ok: false, error: "network" };
	}
}

/**
 * 카드를 열었다고 기기와 계정에 남긴다. 서버 저장이 실패해도 문구 공개는 계속되고, 이 기기에서는 연 카드로 남는다.
 * 연 직후 화면을 떠나도 요청이 끊기지 않게 keepalive 로 보낸다
 */
export function saveCardOpened(kind: CopyKind, judgeDate: string): void {
	markRevealed(kind, judgeDate);
	void apiFetch("/api/cards/open", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ judgeDate, kind }),
		keepalive: true,
	}).catch(() => undefined);
}

/** 이전 기록 보기의 카드 한 장. copy 가 null 이면 아직 받는 중인 어제 돌려까기 */
export interface HistoryCard {
	judgeDate: string;
	kind: CopyKind;
	copy: CopyView | null;
	note: string | null;
	/** 어느 기기에서든 눌러 열었는지 */
	opened: boolean;
}

/** 받은 카드에 아직 없는 어제 돌려까기 자리를 끼워 시간순(가장 최근이 끝)으로 늘어놓는다 */
export function historyCardsOf(view: CardsView): HistoryCard[] {
	const cards: HistoryCard[] = view.cards.map((c) => ({ judgeDate: c.judgeDate, kind: c.copy.kind, copy: c.copy, note: c.note, opened: c.opened }));
	if (view.pendingRoast) cards.push({ judgeDate: view.pendingRoast, kind: "roast", copy: null, note: null, opened: false });
	return cards.sort((a, b) => (a.judgeDate < b.judgeDate ? -1 : a.judgeDate > b.judgeDate ? 1 : 0));
}
