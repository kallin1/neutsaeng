import type { BetPick } from "./bet.ts";
import type { DayResult } from "./home.ts";

/** GET /api/result 응답. 1/1 04:00 전이거나 시즌 결과를 아직 집계하지 않았으면 pending */
export type ResultView = { status: "pending" } | ({ status: "ready" } & SeasonResult);

/** 결과 화면에 이름을 보여 줄 친구 수. 나머지는 "외 N명" */
export const CORRECT_NAMES_LIMIT = 3;

export interface SeasonResult {
	goal: string;
	/** 그 사람의 참여 기간(판정일) */
	startDate: string;
	endDate: string;
	successDays: number;
	joinedDays: number;
	success: boolean;
	/** 참여 기간의 날짜순 결과와 한 줄 기록 */
	days: ResultDay[];
	/** 총평(템플릿) */
	comment: string;
	/** 지금 목표에 건 베팅 수 */
	betCounts: Record<BetPick, number>;
	/** 시즌 결과를 맞힌 베팅 수 */
	correctBets: number;
	/** 시즌 성공을 맞힌 친구 이름(먼저 건 순, CORRECT_NAMES_LIMIT 명까지). 실패했거나 탈퇴한 친구면 없다 */
	correctNames: string[];
}

export interface ResultDay {
	date: string;
	result: DayResult;
	note: string | null;
}
