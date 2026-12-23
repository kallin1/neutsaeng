/**
 * 받은 카드 목록 API 클라이언트. GET /api/cards — 저장된 카드, 어제 돌려까기가 아직 없으면 그 판정일.
 */
import type { CardsView } from "../shared/cards.ts";
import type { CopyKind } from "./components/CopyCard.tsx";
import type { CopyView } from "./copyApi.ts";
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

/** 이전 기록 보기의 카드 한 장. copy 가 null 이면 아직 받는 중인 어제 돌려까기 */
export interface HistoryCard {
	judgeDate: string;
	kind: CopyKind;
	copy: CopyView | null;
	note: string | null;
}

/** 받은 카드에 아직 없는 어제 돌려까기 자리를 끼워 시간순(가장 최근이 끝)으로 늘어놓는다 */
export function historyCardsOf(view: CardsView): HistoryCard[] {
	const cards: HistoryCard[] = view.cards.map((c) => ({ judgeDate: c.judgeDate, kind: c.copy.kind, copy: c.copy, note: c.note }));
	if (view.pendingRoast) cards.push({ judgeDate: view.pendingRoast, kind: "roast", copy: null, note: null });
	return cards.sort((a, b) => (a.judgeDate < b.judgeDate ? -1 : a.judgeDate > b.judgeDate ? 1 : 0));
}
