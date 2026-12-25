import type { BetPick } from "../shared/bet.ts";
import type { ShareVisit } from "./shareApi.ts";
import { dropOnce, putOnce, tabStore, takeOnce, type OnceStore } from "./tabOnce.ts";

/** 공유 화면에서 로그인하러 가기 전에 고른 쪽. 돌아오면 고른 상태로만 보이고, 거는 것은 사용자가 누른다(이 탭에만 저장). */
const KEY = "ns_pick";

export function rememberPick(shareId: string, pick: BetPick, now = Date.now(), store: OnceStore | null = tabStore()): void {
	putOnce(KEY, { shareId, pick }, now, store);
}

export function forgetPick(store: OnceStore | null = tabStore()): void {
	dropOnce(KEY, store);
}

/** 로그인하고 돌아온 사람에게 되돌릴 쪽. 아직 로그인 전이면 꺼내지 않고 두고, 걸 수 없거나 이미 건 쪽과 같으면 버린다 */
export function takePick(
	shareId: string,
	visit: ShareVisit,
	betOpen: boolean,
	now = Date.now(),
	store: OnceStore | null = tabStore(),
): BetPick | null {
	if (visit.viewer === "guest" || visit.viewer === "unknown") return null;
	const saved = takeOnce(KEY, now, store);
	if (saved?.shareId !== shareId || visit.viewer === "owner" || !betOpen || saved.pick === visit.myBet) return null;
	return saved.pick === "success" || saved.pick === "fail" ? saved.pick : null;
}
