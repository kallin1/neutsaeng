import type { BetPick } from "./bet.ts";
import type { CheckView } from "./check.ts";
import { addDays, daysBetween } from "./day.ts";
import type { GoalView } from "./goal.ts";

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

/** 어제가 참여 기간이면 어제 결과와 이미 보여준 그날 카드(없으면 copy null), 성공이면 한 줄 기록 */
export interface YesterdayView {
	judgeDate: string;
	result: DayResult;
	copy: StoredCopyView | null;
	note: string | null;
	/** 어느 기기에서든 이 카드를 눌러 열었는지 */
	opened: boolean;
}

/** GET /api/home 응답. 홈 화면이 쓰는 값을 한 번에 준다(AI 는 부르지 않는다). */
export interface HomeView {
	/** 서버 시각 기준 오늘 판정일 */
	today: string;
	/** 목표가 없으면 null(아래 값도 모두 비어 있다) */
	goal: GoalView | null;
	/** 오늘 체크(안 했으면 null) */
	todayCheck: CheckView | null;
	/** 오늘은 실패라고 남겼는지(체크와 함께일 수 없다) */
	todayFailed: boolean;
	/** 오늘 이미 보여준 칭찬이나 돌려까기(없으면 null — 화면이 /api/copy 로 받는다) */
	todayCopy: StoredCopyView | null;
	/** 어느 기기에서든 오늘 카드를 눌러 열었는지 */
	todayOpened: boolean;
	/** 참여 시작일부터 어제까지 날짜별 결과 */
	results: Record<string, DayResult>;
	/** 어제가 참여 기간이 아니면 null */
	yesterday: YesterdayView | null;
	/** 지금 목표에 건 베팅 수(목표가 없으면 둘 다 0) */
	betCounts: Record<BetPick, number>;
	/** 내가 베팅한 친구가 있는지 */
	hasMyBet: boolean;
	/** 내 공유 링크 ID(목표가 없으면 null) */
	shareId: string | null;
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
