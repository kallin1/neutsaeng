import { RELEASE_DATE, SEASON_LAST_DAY } from "../../shared/day.ts";
import { monthDay } from "../format.ts";
import { seasonResult } from "../mock.ts";
import { useMockState } from "../state.tsx";
import { CardPreview } from "./CardPreview.tsx";
import styles from "./ResultCard.module.css";

/** 결과 카드(1/1, 9:16) — 시즌 결산 */
export function ResultCard() {
	const { goal } = useMockState();
	const { days, closing, correctBettors } = seasonResult;
	const successCount = days.filter((d) => d.result === "success").length;

	return (
		<CardPreview label="결과 카드 미리보기">
			<div className={styles.card}>
				<div className={styles.head}>
					<div className={styles.logo}>늦생</div>
					<div className={styles.tag}>2026 늦생 결산</div>
				</div>
				<div className={styles.score}>
					<div className={styles.big}>
						{successCount}
						<span className={styles.total}>/{days.length}</span>
					</div>
					<div className={styles.goal}>{goal}</div>
				</div>
				<div className={styles.bars} role="img" aria-label={`${days.length}일 중 ${successCount}일 성공`}>
					{days.map((d) => (
						<div key={d.date} className={`${styles.bar} ${d.result === "success" ? styles.success : styles.fail}`} />
					))}
				</div>
				<div className={styles.log}>
					{days.map((d) => (
						<div key={d.date} className={`${styles.row} ${d.note ? "" : styles.rowEmpty}`}>
							<span className={styles.date}>{monthDay(d.date)}</span>
							<span className={d.note ? styles.noteText : styles.noteEmpty}>{d.note ?? "기록 없음"}</span>
						</div>
					))}
				</div>
				<p className={styles.closing}>{closing}</p>
				<div className={styles.foot}>
					<span>성공에 건 친구 {correctBettors}명 적중</span>
					<span>
						{monthDay(RELEASE_DATE)} — {monthDay(SEASON_LAST_DAY)}
					</span>
				</div>
			</div>
		</CardPreview>
	);
}
