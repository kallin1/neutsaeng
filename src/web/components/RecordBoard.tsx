import styles from "./RecordBoard.module.css";

/** 기록판 칸 상태: 성공 / 실패 / 오늘 / 남음 / 시작 전 */
export type DayState = "success" | "fail" | "today" | "left" | "before";

export interface DayCell {
	/** 판정일 YYYY-MM-DD */
	date: string;
	state: DayState;
}

type Props = {
	days: readonly DayCell[];
	/** dark: 남색 배경 위(홈) · cream: 크림 카드 위(공유 페이지) */
	tone?: "dark" | "cream";
	/** lg: 5칸×2줄, 42px, 상태 글자 표시(홈) · sm: 10칸×1줄, 26px(공유 페이지) */
	size?: "lg" | "sm";
};

const STATE_TEXT: Record<DayState, string> = {
	success: "성공",
	fail: "실패",
	today: "오늘",
	left: "남음",
	before: "시작 전",
};

/** 칸 안에 보이는 글자(lg 만). 남음·시작 전은 날짜만. */
const CELL_LABEL: Partial<Record<DayState, string>> = {
	success: "성공",
	fail: "실패",
	today: "오늘",
};

/** "2026-12-24" → 24, "12/24" (날짜 계산이 아니라 문자열 표기만 바꾼다) */
const dayOfMonth = (date: string) => Number(date.slice(8, 10));
const monthDay = (date: string) => `${Number(date.slice(5, 7))}/${dayOfMonth(date)}`;

/** 기록판: 시즌 10일을 칸으로 보여준다. */
export function RecordBoard({ days, tone = "dark", size = "lg" }: Props) {
	const summary = days.map((d) => `${monthDay(d.date)} ${STATE_TEXT[d.state]}`).join(", ");
	return (
		<div role="img" aria-label={summary} className={`${styles.board} ${styles[size]}`}>
			{days.map((d) => (
				<div key={d.date} className={`${styles.cell} ${styles[tone]} ${styles[d.state]}`}>
					{dayOfMonth(d.date)}
					{size === "lg" && CELL_LABEL[d.state] && <span className={styles.stateText}>{CELL_LABEL[d.state]}</span>}
				</div>
			))}
		</div>
	);
}
