import type { DayResult } from "./home.ts";
import { joinedDaysOf } from "./goal.ts";
import { isSeasonSuccess, PASS_RATIO } from "./season.ts";

export type BetPick = "success" | "fail";

/** 베팅 두 쪽을 부르는 말. 저장 값(success, fail)과 달리 화면에는 이 말만 쓴다 */
export const BET_RATE = `${PASS_RATIO.num}/${PASS_RATIO.den}`;
export const BET_SIDE: Record<BetPick, string> = { success: "이상", fail: "미만" };

/** 한 줄로 쓸 때. "2/3 이상" */
export function betLabel(pick: BetPick): string {
	return `${BET_RATE} ${BET_SIDE[pick]}`;
}

/** POST /api/bets 응답의 베팅 */
export interface BetView {
	pick: BetPick;
	/** 마지막으로 걸거나 바꾼 시각(epoch ms) */
	updatedAt: number;
}

/** POST /api/bets 응답 */
export interface PlacedBet {
	bet: BetView;
	/** 저장한 뒤 지금 목표에 건 베팅 수(그 사이 다른 사람의 베팅 포함) */
	betCounts: Record<BetPick, number>;
}

/** GET /api/bets/mine 응답 */
export interface BetsOnMe {
	/** 지금 목표에 건 베팅 수 */
	counts: Record<BetPick, number>;
	/** 지금 목표에 건 베팅부터 최근에 걸거나 바꾼 순 */
	bets: BetOnMe[];
}

export interface BetOnMe {
	/** 건 사람이 탈퇴했으면 null */
	name: string | null;
	pick: BetPick;
	/** 고치기 전 목표에 건 베팅('목표 바뀜'), 적중 계산에서 뺀다 */
	goalChanged: boolean;
}

/** 베팅을 받는지 정하는 값. 홈과 공유 응답에서 그대로 온다 */
export interface BetTerms {
	/** 서버 시각 기준 오늘 판정일 */
	today: string;
	startDate: string;
	endDate: string;
	betDeadlineDate: string | null;
	/** 참여 시작일부터 어제까지 날짜별 결과 */
	results: Readonly<Record<string, DayResult>>;
	todayDone: boolean;
	todayFailed: boolean;
}

/**
 * 지금 베팅을 받는지. 마감일 안이고 이상과 미만이 둘 다 아직 가능할 때만(참여 1일이면 마감일이 없어 받지 않는다).
 * 저장할 때는 같은 조건을 SQL 로 본다(src/worker/routes/bets.ts)
 */
export function isBetOpen({ today, startDate, endDate, betDeadlineDate, results, todayDone, todayFailed }: BetTerms): boolean {
	if (betDeadlineDate === null || today > betDeadlineDate) return false;
	const joinedDays = joinedDaysOf({ startDate, endDate });
	const past = Object.values(results);
	const successDays = past.filter((r) => r === "success").length + (todayDone ? 1 : 0);
	const failDays = past.filter((r) => r === "fail").length + (todayFailed ? 1 : 0);
	return !isSeasonSuccess(successDays, joinedDays) && isSeasonSuccess(joinedDays - failDays, joinedDays);
}
