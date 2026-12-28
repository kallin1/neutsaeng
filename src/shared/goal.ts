import { addDays, daysBetween, SEASON_LAST_DAY } from "./day.ts";

/** 목표 문구 최대 길이 */
export const GOAL_MAX_LENGTH = 20;

/** 등록하거나 고친 판정일로 정해지는 참여 기간. 날짜는 모두 판정일(YYYY-MM-DD). */
export interface GoalPeriod {
	startDate: string;
	endDate: string;
	joinedDays: number;
	/** 이 판정일까지 목표를 고칠 수 있다. 참여 1일이면 고칠 수 없어 null. DB 열 이름은 bet_deadline_date(베팅 마감일이 있던 때의 이름) */
	editDeadlineDate: string | null;
}

/** 목표 API 응답의 목표 */
export interface GoalView extends GoalPeriod {
	text: string;
	/** 목표를 이미 고쳤는지(1번만 고칠 수 있다) */
	edited: boolean;
	/** 서버 시각 기준으로 오늘 고칠 수 있는지 */
	editableToday: boolean;
}

/** 참여 일수. 시작일과 종료일을 모두 센다 */
export function joinedDaysOf(period: { startDate: string; endDate: string }): number {
	return daysBetween(period.startDate, period.endDate) + 1;
}

/** 등록하거나 고친 판정일의 참여 기간. 시즌이 끝난 뒤면 null. 목표 수정 기한은 참여 일수의 절반(내림)째 날 */
export function goalPeriodFrom(startDate: string): GoalPeriod | null {
	const joinedDays = joinedDaysOf({ startDate, endDate: SEASON_LAST_DAY });
	if (joinedDays < 1) return null;
	const period = { startDate, endDate: SEASON_LAST_DAY, joinedDays };
	if (joinedDays === 1) return { ...period, editDeadlineDate: null };
	return { ...period, editDeadlineDate: addDays(startDate, Math.floor(joinedDays / 2) - 1) };
}
