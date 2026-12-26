/**
 * 홈 카드: 가장 최근 기록 한 장. 오늘 체크했으면 오늘의 칭찬, 실패로 남겼으면 오늘의 돌려까기, 아니면 어제 결과에 따라 어제의 칭찬이나 돌려까기.
 */
import type { YesterdayView } from "../shared/home.ts";
import type { CopyKind } from "./components/CopyCard.tsx";
import type { CopyView } from "./copyApi.ts";

export interface HomeCard {
	judgeDate: string;
	kind: CopyKind;
	/** 카드 위 구역 제목 */
	title: "오늘의 카드" | "어제의 카드";
	/** null 이면 홈이 POST /api/copy 로 받는다(오늘 카드, 어제 돌려까기) */
	copy: CopyView | null;
	note: string | null;
	/** 어느 기기에서든 눌러 열었는지 */
	opened: boolean;
}

/** 카드 한 장을 가리키는 이름 */
export const cardKeyOf = (card: Pick<HomeCard, "kind" | "judgeDate">): string => `${card.kind}:${card.judgeDate}`;

/**
 * 카드 팝업을 저절로 띄울지. 연 적 없는 카드를 홈에 들어올 때마다 한 번 띄운다.
 * shownKey(이번 화면에서 이미 띄운 카드)가 없으면 열지 않고 닫은 카드나 저장소를 못 쓰는 기기에서 닫자마자 다시 뜬다
 */
export function shouldAutoOpen(input: { cardKey: string; shownKey: string | null; popupOpen: boolean; revealed: boolean }): boolean {
	return !input.popupOpen && !input.revealed && input.shownKey !== input.cardKey;
}

export function homeCardOf(input: {
	today: string;
	todayDone: boolean;
	todayFailed: boolean;
	todayNote: string;
	todayCopy: CopyView | null;
	todayOpened: boolean;
	yesterday: YesterdayView | null;
}): HomeCard | null {
	const { today, todayDone, todayFailed, todayNote, todayCopy, todayOpened, yesterday } = input;
	if (todayDone) {
		return { judgeDate: today, kind: "praise", title: "오늘의 카드", copy: todayCopy, note: todayNote, opened: todayOpened };
	}
	if (todayFailed) {
		return { judgeDate: today, kind: "roast", title: "오늘의 카드", copy: todayCopy, note: null, opened: todayOpened };
	}
	if (!yesterday) return null;
	if (yesterday.result === "fail") {
		return { judgeDate: yesterday.judgeDate, kind: "roast", title: "어제의 카드", copy: yesterday.copy, note: null, opened: yesterday.opened };
	}
	// 지난 날 칭찬은 새로 만들지 않아서 못 받았으면 보여줄 카드가 없다
	if (!yesterday.copy) return null;
	return { judgeDate: yesterday.judgeDate, kind: "praise", title: "어제의 카드", copy: yesterday.copy, note: yesterday.note ?? "", opened: yesterday.opened };
}
