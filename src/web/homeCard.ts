/**
 * 홈 카드: 가장 최근 기록 한 장. 오늘 체크했으면 오늘의 칭찬, 아니면 어제 결과에 따라 어제의 칭찬이나 돌려까기.
 */
import type { YesterdayView } from "../shared/home.ts";
import type { CopyKind } from "./components/CopyCard.tsx";
import type { CopyView } from "./copyApi.ts";

export interface HomeCard {
	judgeDate: string;
	kind: CopyKind;
	/** 카드 위 구역 제목 */
	title: "오늘의 카드" | "어제의 카드";
	/** null 이면 홈이 POST /api/copy 로 받는다(오늘 칭찬, 어제 돌려까기) */
	copy: CopyView | null;
	note: string | null;
}

export function homeCardOf(input: {
	today: string;
	todayDone: boolean;
	todayNote: string;
	todayCopy: CopyView | null;
	yesterday: YesterdayView | null;
}): HomeCard | null {
	const { today, todayDone, todayNote, todayCopy, yesterday } = input;
	if (todayDone) {
		return { judgeDate: today, kind: "praise", title: "오늘의 카드", copy: todayCopy, note: todayNote };
	}
	if (!yesterday) return null;
	if (yesterday.result === "fail") {
		return { judgeDate: yesterday.judgeDate, kind: "roast", title: "어제의 카드", copy: yesterday.copy, note: null };
	}
	// 지난 날 칭찬은 새로 만들지 않아서 못 받았으면 보여줄 카드가 없다
	if (!yesterday.copy) return null;
	return { judgeDate: yesterday.judgeDate, kind: "praise", title: "어제의 카드", copy: yesterday.copy, note: yesterday.note ?? "" };
}
