import type { CheckView } from "./check.ts";
import { addDays, daysBetween } from "./day.ts";
import type { GoalView } from "./goal.ts";

/** 친구에게 보일 이름 최대 길이(글자 수) */
export const NAME_MAX_LENGTH = 10;

/** 앞뒤 공백을 빼고 안쪽 연속 공백은 하나로. 문자열이 아니거나 비었거나 너무 길거나 제어 문자가 있으면 null. */
export function normalizeDisplayName(raw: unknown): string | null {
	if (typeof raw !== "string" || /\p{Cc}/u.test(raw)) return null;
	const name = raw.trim().replace(/\s+/g, " ");
	const length = [...name].length;
	return length >= 1 && length <= NAME_MAX_LENGTH ? name : null;
}

export type DayResult = "success" | "fail";

/** 화면에 보여줄 저장된 문구(/api/copy 응답의 copy 와 같은 모양) */
export interface StoredCopyView {
	kind: "praise" | "roast";
	text: string;
	meme?: { memeId: string; top?: string; bottom?: string };
	source: "ai" | "spare" | "common";
	reason?: string;
	style?: "note" | "meme";
}

/** GET /api/me 응답. 홈·돌려까기 화면이 쓰는 값을 한 번에 준다(AI 는 부르지 않는다). */
export interface MeView {
	user: { displayName: string; provider: string | null; joinedDate: string };
	/** 서버 시각 기준 오늘 판정일 */
	today: string;
	/** 목표가 없으면 null(아래 값도 모두 비어 있다) */
	goal: GoalView | null;
	/** 오늘 체크(안 했으면 null) */
	todayCheck: CheckView | null;
	/** 오늘 이미 보여준 칭찬(없으면 null — 화면이 /api/copy 로 받는다) */
	todayCopy: StoredCopyView | null;
	/** 참여 시작일부터 어제까지 날짜별 결과 */
	results: Record<string, DayResult>;
	/** 어제가 참여 기간이고 실패였으면 그 판정일과 이미 보여준 돌려까기(없으면 roast null) */
	yesterdayFail: { judgeDate: string; roast: StoredCopyView | null } | null;
	/** 친구 목록(/api/friends)에 나오는 사람 수 */
	friendCount: number;
	/** 지금 목표에 건 베팅 수(목표가 없으면 0) */
	betCount: number;
}

/**
 * 참여 시작일부터 어제(또는 끝 날짜)까지의 날짜별 결과.
 * 판정이 있으면 그대로, 아직 없으면(04:00~04:05 판정 cron 전) 체크 유무로 같은 규칙을 적용한다.
 */
export function dayResultsOf(input: {
	startDate: string;
	endDate: string;
	today: string;
	judgments: ReadonlyMap<string, boolean>;
	checkDates: ReadonlySet<string>;
}): Record<string, DayResult> {
	const last = daysBetween(input.endDate, addDays(input.today, -1)) > 0 ? input.endDate : addDays(input.today, -1);
	const results: Record<string, DayResult> = {};
	for (let d = input.startDate; daysBetween(d, last) >= 0; d = addDays(d, 1)) {
		const judged = input.judgments.get(d);
		results[d] = (judged ?? input.checkDates.has(d)) ? "success" : "fail";
	}
	return results;
}
