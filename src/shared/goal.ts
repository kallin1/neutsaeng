import { addDays, daysBetween, SEASON_LAST_DAY } from "./day.ts";

/** 목표 문구 최대 길이 */
export const GOAL_MAX_LENGTH = 20;

/** 등록하거나 고친 판정일로 정해지는 참여 기간. 날짜는 모두 판정일(YYYY-MM-DD). */
export interface GoalPeriod {
	startDate: string;
	endDate: string;
	joinedDays: number;
	/** 이 판정일의 판정 시각에 베팅과 목표 수정이 마감된다. 참여 1일이면 둘 다 없어 null. */
	betDeadlineDate: string | null;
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

/**
 * 등록한 판정일의 참여 기간. 시즌이 끝난 뒤면 null.
 * 베팅 마감은 참여 일수의 절반(내림)째 날. 목표 수정 기간은 베팅 기간과 같다.
 */
export function goalPeriodFrom(startDate: string): GoalPeriod | null {
	const joinedDays = joinedDaysOf({ startDate, endDate: SEASON_LAST_DAY });
	if (joinedDays < 1) return null;
	const period = { startDate, endDate: SEASON_LAST_DAY, joinedDays };
	if (joinedDays === 1) return { ...period, betDeadlineDate: null };
	return { ...period, betDeadlineDate: addDays(startDate, Math.floor(joinedDays / 2) - 1) };
}

/** 고친 판정일의 참여 기간. 친구가 새 목표에 걸 시간이 있도록 고친 날에는 마감하지 않는다 */
export function editedGoalPeriodFrom(editDate: string): GoalPeriod | null {
	const period = goalPeriodFrom(editDate);
	if (period?.betDeadlineDate !== editDate) return period;
	return { ...period, betDeadlineDate: addDays(editDate, 1) };
}
