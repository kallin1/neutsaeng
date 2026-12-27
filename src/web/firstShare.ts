import { putOnce, tabStore, takeOnce, type OnceStore } from "./tabOnce.ts";

/** 첫 목표를 등록하고 처음 들어온 홈에서 친구에게 공유해 보라는 팝업을 한 번만 띄우려고 남긴다(이 탭에만 저장). */
const KEY = "ns_first_share";

export function rememberFirstShare(now = Date.now(), store: OnceStore | null = tabStore()): void {
	putOnce(KEY, {}, now, store);
}

export function takeFirstShare(now = Date.now(), store: OnceStore | null = tabStore()): boolean {
	return takeOnce(KEY, now, store) !== null;
}
