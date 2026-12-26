import { dropOnce, putOnce, tabStore, takeOnce, type OnceStore } from "./tabOnce.ts";

/** 공유 화면에서 "나도 목표 세우고 공유하기"를 누른 사람이 목표를 등록하면 공유할 친구. 로그인하고 돌아와도 남게 이 탭에만 둔다. */
const KEY = "ns_share_to";

export interface PendingShare {
	/** 친구의 공유 링크 ID */
	shareId: string;
	name: string;
}

export function rememberShare(share: PendingShare, now = Date.now(), store: OnceStore | null = tabStore()): void {
	putOnce(KEY, { ...share }, now, store);
}

export function forgetShare(store: OnceStore | null = tabStore()): void {
	dropOnce(KEY, store);
}

/** 목표 등록 화면은 로그인 앞뒤로 두 번 열릴 수 있어, 꺼낸 값을 다시 넣어 둔다. 등록이 끝나면 forgetShare 로 지운다 */
export function pendingShare(now = Date.now(), store: OnceStore | null = tabStore()): PendingShare | null {
	const saved = takeOnce(KEY, now, store);
	if (typeof saved?.shareId !== "string" || typeof saved.name !== "string") return null;
	const share = { shareId: saved.shareId, name: saved.name };
	rememberShare(share, now, store);
	return share;
}
