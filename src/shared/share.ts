import type { BetPick, BetView } from "./bet.ts";
import type { DayResult } from "./home.ts";

/** 공유 링크 ID: base64url 16바이트(22자). 로그인 후 돌아갈 경로(next) 검사에도 쓴다. */
export const SHARE_ID_PATTERN = /^[A-Za-z0-9_-]{22}$/;

export function isShareId(value: string): boolean {
	return SHARE_ID_PATTERN.test(value);
}

/**
 * 로그인 후 돌아갈 경로(next)에서 공유 ID. `/s/<ID>` 꼴만 받는다(다른 경로를 받으면 오픈 리다이렉트가 된다).
 * 받을 수 없으면 null.
 */
export function shareIdFromNext(next: string | null): string | null {
	const m = next === null ? null : /^\/s\/([^/]+)$/.exec(next);
	return m && isShareId(m[1]!) ? m[1]! : null;
}

/** GET /api/share/:id 응답. 로그인 없이 보이는 값만 담는다. */
export interface ShareView {
	displayName: string;
	goal: { text: string; startDate: string; endDate: string };
	/** 서버 시각 기준 오늘 판정일 */
	today: string;
	/** 참여 시작일부터 어제까지 날짜별 결과 */
	results: Record<string, DayResult>;
	todayDone: boolean;
	/** 오늘을 실패로 남겼는지(체크와 함께일 수 없다) */
	todayFailed: boolean;
	/** 오늘 포함 시즌 남은 날 수 */
	daysLeft: number;
	/** 이 판정일의 판정 시각에 베팅이 마감된다. 참여 1일이면 베팅이 없어 null */
	betDeadlineDate: string | null;
	/** 지금 목표에 건 베팅 수 */
	betCounts: Record<BetPick, number>;
}

/** POST /api/share/:id/view 응답 */
export interface MyBetOnShare {
	/** 지금 목표에 건 내 베팅. 안 걸었거나 자기 링크면 null */
	myBet: BetView | null;
	/** 고치기 전 목표에 걸었는데 지금 목표에는 아직 안 걸었으면 true('목표 바뀜', 다시 고를 수 있다) */
	goalChanged: boolean;
	/** 보는 사람이 링크 주인인지 */
	isOwner: boolean;
	/** 보는 사람에게 등록한 목표가 있는지 */
	hasGoal: boolean;
	/** 내 목표를 공유할 상대(링크 주인)의 ID. 자기 링크거나 상대가 이미 내 목표를 볼 수 있으면 null */
	shareTo: string | null;
}
