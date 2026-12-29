import { addDays, daysBetween, SEASON_LAST_DAY } from "../shared/day.ts";
import type { DayCell } from "./components/RecordBoard.tsx";

export type DayResult = "success" | "fail";

/** 시즌 첫날부터 마지막 날까지의 판정일 목록 */
export function seasonDates(seasonStart: string): string[] {
	const count = daysBetween(seasonStart, SEASON_LAST_DAY) + 1;
	return Array.from({ length: Math.max(0, count) }, (_, i) => addDays(seasonStart, i));
}

/**
 * 기록판 칸 상태를 만든다(화면 표시용 — 판정은 서버 cron 이 한다).
 * 시작 전 / 지난 날(결과 없으면 실패) / 오늘(체크했으면 성공, 실패로 남겼으면 실패) / 남은 날.
 */
export function boardCells(input: {
	seasonStart: string;
	startDate: string;
	today: string;
	results: Readonly<Record<string, DayResult>>;
	todayDone: boolean;
	/** 오늘을 실패로 남겼는지 */
	todayFailed?: boolean;
}): DayCell[] {
	return seasonDates(input.seasonStart).map((date) => {
		if (daysBetween(input.startDate, date) < 0) return { date, state: "before" };
		const fromToday = daysBetween(input.today, date);
		if (fromToday < 0) return { date, state: input.results[date] ?? "fail" };
		if (fromToday === 0) return { date, state: input.todayDone ? "success" : input.todayFailed ? "fail" : "today" };
		return { date, state: "left" };
	});
}

/** 참여 시작일부터 시즌 마지막 날까지의 칸. 시작 전 날짜는 넣지 않는다. */
export function joinedCells(input: Omit<Parameters<typeof boardCells>[0], "seasonStart">): DayCell[] {
	return boardCells({ ...input, seasonStart: input.startDate });
}
