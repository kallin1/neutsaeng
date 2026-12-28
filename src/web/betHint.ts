import { deviceStore, type KeyValueStore } from "./reveal.ts";

/** 홈의 "친구에게 공유하고 베팅 받아 보세요!" 말풍선을 마지막으로 띄운 판정일(기기에 저장) */
const KEY = "ns_bet_hint";

/** 오늘 처음이면 띄웠다고 적고 true. 적지 못하면 들어올 때마다 뜨지 않게 false */
export function takeBetHint(today: string, store: KeyValueStore | null = deviceStore()): boolean {
	try {
		if (!store || store.getItem(KEY) === today) return false;
		store.setItem(KEY, today);
		return true;
	} catch {
		return false;
	}
}
