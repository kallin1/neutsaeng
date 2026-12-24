import { daysBetween, SEASON_LAST_DAY } from "../shared/day.ts";

/** 홈 양초 단계. 남은 날에 따라 색(tokens.css 의 [data-phase])과 양초 모양이 바뀐다 */
export type Phase = "start" | "mid" | "last" | "closed";

export interface PhaseView {
	phase: Phase;
	/** 배지 글자: "D-5", 마지막 날은 "D-DAY", 끝나면 "CLOSED" */
	badge: string;
	/** 양초 위 한 줄 */
	mood: string;
	/** 오늘 체크했을 때 목표 상자에 찍히는 도장 */
	stamp: string;
	/** 양초 몸통이 남은 비율(0~1). 그 사람 참여 기간 중 오늘 포함 남은 날 / 참여 일수 */
	wax: number;
}

const COPY: Record<Phase, { mood: string; stamp: string }> = {
	start: { mood: "아직 시간 많음 (가장 위험한 시기)", stamp: "기선제압 완료" },
	mid: { mood: "슬슬 현실 자각 타임 오는 중", stamp: "오늘도 생존" },
	last: { mood: "비상 비상! 촛농 다 녹았음", stamp: "기적의 생환" },
	closed: { mood: "올해 영업 끝. 수고했어요!", stamp: "영업 종료" },
};

/** 판정일 기준. 시즌 마지막 날까지 남은 날로 단계를 정한다(마지막 날 0) */
export function phaseOf(today: string, startDate: string): PhaseView {
	const left = daysBetween(today, SEASON_LAST_DAY);
	const phase: Phase = left < 0 ? "closed" : left <= 1 ? "last" : left <= 4 ? "mid" : "start";
	const joined = daysBetween(startDate, SEASON_LAST_DAY) + 1;
	const wax = left < 0 ? 0 : Math.min(1, Math.max(0, (left + 1) / Math.max(1, joined)));
	const badge = left < 0 ? "CLOSED" : left === 0 ? "D-DAY" : `D-${left}`;
	return { phase, badge, wax, ...COPY[phase] };
}
