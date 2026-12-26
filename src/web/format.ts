import { daysBetween, SEASON_LAST_DAY, weekdayOf } from "../shared/day.ts";

// 화면 표기용 문자열 변환. 날짜 계산은 하지 않는다(필요하면 src/shared/day.ts).

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

/** "2026-12-24" → "12/24" */
export function monthDay(judgeDate: string): string {
	return `${Number(judgeDate.slice(5, 7))}/${Number(judgeDate.slice(8, 10))}`;
}

/** "2026-12-24" → "24" */
export function dayOfMonth(judgeDate: string): number {
	return Number(judgeDate.slice(8, 10));
}

/** "2026-12-24" → "12/24 (목)" */
export function monthDayWeekday(judgeDate: string): string {
	return `${monthDay(judgeDate)} (${WEEKDAYS[weekdayOf(judgeDate)]})`;
}

/** 남은 밀리초 → "07:21:08" (음수면 00:00:00) */
export function hms(ms: number): string {
	const total = Math.max(0, Math.floor(ms / 1000));
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
}

/** 시작 화면에서 한 줄씩 나오는 숫자. 6일 남았으면 "6.", "6주?", "6… 5… 4…" */
export function countdownLines(daysLeft: number): string[] {
	if (daysLeft <= 0) return ["끝."];
	const last = Array.from({ length: Math.min(3, daysLeft) }, (_, i) => `${daysLeft - i}…`).join(" ");
	return [`${daysLeft}.`, `${daysLeft}주?`, last];
}

/** 2027년 1월 1일까지 디데이. 오늘도 체크하는 날이라 오늘을 넣어 센 남은 날과 같다: 12/26 "D-6", 12/31 "D-1", 지나면 "끝" */
export function seasonDday(judgeDate: string): string {
	const left = daysBetween(judgeDate, SEASON_LAST_DAY) + 1;
	return left > 0 ? `D-${left}` : "끝";
}
