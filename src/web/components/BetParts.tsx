import type { BetPick } from "../../shared/bet.ts";
import { type BetCounts, betPercents } from "../bet.ts";
import styles from "./BetParts.module.css";

const PICK_LABEL: Record<BetPick, string> = { success: "성공에 걺", fail: "실패에 걺" };

/** 성공, 실패 수와 비율 막대 */
export function BetStats({ counts }: { counts: BetCounts }) {
	// 아무도 안 걸었으면 시안처럼 반반으로 둔다
	const pct = counts.success + counts.fail === 0 ? { success: 50, fail: 50 } : betPercents(counts);
	return (
		<div className={styles.stats}>
			<div className={styles.counters}>
				<span className={`${styles.count} ${styles.success}`}>
					성공 <span className={styles.mono}>{counts.success}</span>
				</span>
				<span className={`${styles.count} ${styles.fail}`}>
					실패 <span className={styles.mono}>{counts.fail}</span>
				</span>
			</div>
			<div className={styles.bar} role="img" aria-label={`성공 대 실패 비율 ${pct.success} 대 ${pct.fail}`}>
				<div className={styles.barSuccess} style={{ width: `${pct.success}%` }} />
				<div className={styles.barFail} style={{ width: `${pct.fail}%` }} />
			</div>
		</div>
	);
}

/** 어느 쪽에 걸었는지 표시 */
export function BetPickChip({ pick }: { pick: BetPick }) {
	return <span className={`${styles.pick} ${styles[pick]}`}>{PICK_LABEL[pick]}</span>;
}

/** 베팅 마감 안내 상자. 내용은 betDeadlineNotice */
export function BetDeadlineBox({ title, text }: { title: string; text: string }) {
	return (
		<div className={styles.deadline}>
			<p className={styles.deadlineTitle}>{title}</p>
			<p className={styles.deadlineText}>{text}</p>
		</div>
	);
}
