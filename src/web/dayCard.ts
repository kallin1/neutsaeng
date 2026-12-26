/**
 * 공유할 일일 카드. 문구와 한 줄 기록은 받은 카드 목록(GET /api/cards), 목표와 기록은 홈 데이터(GET /api/home)에서 가져온다.
 */
import { fallbackSeed, pickFallback } from "../copy/fallback.ts";
import type { CardsView } from "../shared/cards.ts";
import { daysBetween } from "../shared/day.ts";
import type { HomeView } from "../shared/home.ts";
import type { CopyKind } from "./components/CopyCard.tsx";
import { memeOf } from "./copyApi.ts";

export interface DayShareCard {
	judgeDate: string;
	kind: CopyKind;
	text: string;
	/** 실패한 날은 체크가 없어 null */
	note: string | null;
	meme?: { memeId: string; top: string; bottom: string };
	goal: string;
	/** 참여 며칠째인지 */
	dayNumber: number;
	/** 그날까지 성공한 날 수 */
	successDays: number;
}

type CardFace = Pick<DayShareCard, "kind" | "text" | "note" | "meme">;

/** 그 판정일 카드. 받은 카드가 없거나 목표를 고치기 전이면(일수와 목표를 맞게 적을 수 없다) null */
export function dayShareCardOf(date: string, home: HomeView, cards: CardsView): DayShareCard | null {
	const goal = home.goal;
	if (!goal || date < goal.startDate) return null;
	const face = cardFaceOf(date, home, cards);
	if (!face) return null;
	const todayDone = date === home.today && home.todayCheck !== null;
	const pastSuccess = Object.entries(home.results).filter(([d, r]) => d <= date && r === "success").length;
	return {
		judgeDate: date,
		...face,
		goal: goal.text,
		dayNumber: daysBetween(goal.startDate, date) + 1,
		successDays: pastSuccess + (todayDone ? 1 : 0),
	};
}

/** 저장된 카드. 없으면 홈 카드가 보여 준 공용 문구(오늘 카드, 어제 실패 카드를 못 받았을 때) */
function cardFaceOf(date: string, home: HomeView, cards: CardsView): CardFace | null {
	const stored = cards.cards.find((c) => c.judgeDate === date);
	if (stored) {
		const { kind, text } = stored.copy;
		const meme = memeOf(stored.copy);
		return { kind, text, note: kind === "praise" ? stored.note || null : null, ...(meme ? { meme } : {}) };
	}
	if (date === home.today && home.todayCheck) return fallbackFace("praise", date, home.todayCheck.note || null);
	if (date === home.today && home.todayFailed) return fallbackFace("roast", date, null, true);
	if (date === home.yesterday?.judgeDate && home.yesterday.result === "fail") return fallbackFace("roast", date, null);
	return null;
}

function fallbackFace(kind: CopyKind, date: string, note: string | null, sameDay = false): CardFace {
	return { kind, text: pickFallback(kind, fallbackSeed(date), sameDay), note };
}
