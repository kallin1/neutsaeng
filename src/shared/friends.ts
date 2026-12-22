import type { BetPick } from "./bet.ts";
import type { DayResult } from "./home.ts";

/** GET /api/friends 응답 */
export interface FriendsView {
	/** 서버 시각 기준 오늘 판정일 */
	today: string;
	friends: FriendView[];
}

export interface FriendView {
	userId: string;
	displayName: string;
	/** 내가 상대 목표를 볼 수 있을 때만(링크를 엶, 베팅함, 나에게 공개함), 아니면 null */
	visible: FriendGoalView | null;
	/** 상대가 나의 지금 목표에 건 쪽 */
	theirBet: BetPick | null;
	/** 상대가 내 목표를 볼 수 있는지(내 링크를 엶, 나에게 베팅함, 내가 공개함). 공개할 사람을 고를 때 뺀다 */
	canSeeMyGoal: boolean;
}

export interface FriendGoalView {
	shareId: string;
	goal: { text: string; startDate: string; endDate: string };
	/** 참여 시작일부터 어제까지 날짜별 결과 */
	results: Record<string, DayResult>;
	todayDone: boolean;
	/** 상대의 지금 목표에 내가 건 쪽 */
	myBet: BetPick | null;
}
