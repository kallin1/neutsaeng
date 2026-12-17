import { daysBetween, daysLeft, deadlineOf } from "../../shared/day.ts";
import { CopyCard } from "../components/CopyCard.tsx";
import { ShareCardFrame } from "../components/ShareCardFrame.tsx";
import { monthDay } from "../format.ts";
import { dayCard, homeScenarios } from "../mock.ts";
import { useMockState } from "../state.tsx";
import { CardPreview } from "./CardPreview.tsx";
import styles from "./DayCard.module.css";

/** Day 공유 카드(9:16) — 완료한 날의 칭찬 */
export function DayCard() {
	const { goal } = useMockState();
	const { startDate, results } = homeScenarios.normal;
	const dayIndex = daysBetween(startDate, dayCard.judgeDate) + 1;
	// 지난 날 성공 수 + 오늘(완료)
	const successDays = Object.values(results).filter((r) => r === "success").length + 1;
	// 그 판정일 안의 한 시각(마감 1ms 전)으로 남은 날을 센다
	const left = daysLeft(new Date(deadlineOf(dayCard.judgeDate).getTime() - 1));

	return (
		<CardPreview label="Day 카드 미리보기">
			<ShareCardFrame label={`DAY ${dayIndex} · ${monthDay(dayCard.judgeDate)}`}>
				<CopyCard
					kind="praise"
					variant="big"
					fill
					text={dayCard.text}
					footer={
						<>
							<div className={styles.goal}>{goal}</div>
							<div className={styles.note}>오늘 한 줄: {dayCard.note}</div>
						</>
					}
				/>
				<div className={styles.stats}>
					<span>
						{dayIndex}일 중 {successDays}일 성공
					</span>
					<span>2026년 남은 {left}일</span>
				</div>
			</ShareCardFrame>
		</CardPreview>
	);
}
