/** 목표 문구 최대 길이 */
export const GOAL_MAX_LENGTH = 20;

/** 목표 API 응답의 목표. 날짜는 모두 판정일(YYYY-MM-DD). */
export interface GoalView {
	text: string;
	startDate: string;
	endDate: string;
	joinedDays: number;
}
