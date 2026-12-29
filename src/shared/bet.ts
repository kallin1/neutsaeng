import type { DayResult } from "./home.ts";
import { joinedDaysOf } from "./goal.ts";
import { isSeasonSuccess, PASS_RATIO, seasonPassDays } from "./season.ts";

export type BetPick = "success" | "fail";

/** 사람마다 다른 날 수로 말할 수 없는 곳에 쓰는 기준 비율 */
export const BET_RATE = `${PASS_RATIO.num}/${PASS_RATIO.den}`;
const BET_SIDE: Record<BetPick, string> = { success: "이상", fail: "미만" };
/** 문장에서 두 쪽을 부르는 말. "못"과 "한다"가 다른 줄로 갈라지지 않게 줄바꿈 없는 공백을 쓴다 */
const BET_VERB: Record<BetPick, string> = { success: "한다", fail: "못\u00a0한다" };

/** 항목에 쓰는 말. "4일 이상", "4일 미만". joinedDays 를 모르면 null, 날 수 대신 비율로 쓴다 */
export function betLabel(pick: BetPick, joinedDays: number | null): string {
	return `${joinedDays === null ? BET_RATE : `${seasonPassDays(joinedDays)}일`} ${BET_SIDE[pick]}`;
}

/** 문장에 쓰는 말. "4일 이상 한다", "4일 이상은 못 한다". "은"이 없으면 못 한 날이 4일 이상이라는 뜻으로도 읽힌다 */
export function betPhrase(pick: BetPick, joinedDays: number): string {
	return `${betLabel("success", joinedDays)}${pick === "fail" ? "은" : ""} ${BET_VERB[pick]}`;
}

/** POST /api/bets 응답의 베팅 */
export interface BetView {
	pick: BetPick;
	/** 건 시각(epoch ms). 베팅을 바꿀 수 있던 때 바꿨으면 바꾼 시각 */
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
	/** 지금 목표에 건 베팅부터 최근에 건 순 */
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
}

/**
 * 지금 베팅을 받는지. 결과가 이미 정해졌어도 시즌 끝까지 받는다(참여 1일이면 받지 않는다).
 * 저장할 때는 같은 조건을 SQL 로 본다(src/worker/routes/bets.ts)
 */
export function isBetOpen({ today, startDate, endDate }: BetTerms): boolean {
	return joinedDaysOf({ startDate, endDate }) >= 2 && today <= endDate;
}

/** 남은 날을 다 해도, 다 안 해도 이상인지 미만인지가 같은지. results 는 확정된 날짜별 결과 */
export function isResultDecided({ startDate, endDate, results }: GoalPeriodResults): boolean {
	const joinedDays = joinedDaysOf({ startDate, endDate });
	const past = Object.values(results);
	const successDays = past.filter((r) => r === "success").length;
	const failDays = past.filter((r) => r === "fail").length;
	return isSeasonSuccess(successDays, joinedDays) || !isSeasonSuccess(joinedDays - failDays, joinedDays);
}

interface GoalPeriodResults {
	startDate: string;
	endDate: string;
	results: Readonly<Record<string, DayResult>>;
}
