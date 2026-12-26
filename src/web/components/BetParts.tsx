import { BET_RATE, BET_SIDE, betLabel, type BetPick } from "../../shared/bet.ts";
import { type BetCounts, betPercents } from "../bet.ts";
import type { FlameLevel } from "../flame.ts";
import { Candle } from "./Candle.tsx";
import styles from "./BetParts.module.css";

/** 이상은 활활 타는 촛불, 미만은 작은 촛불 */
const SIDE: Record<BetPick, { hint: string; level: FlameLevel }> = {
	success: { hint: "불타오르네!!", level: 4 },
	fail: { hint: "여유롭게... 잔잔하게...", level: 1 },
};
const SIDES = ["success", "fail"] as const;

/** 걸기 전 카드의 두 줄 라벨. 스크린 리더는 한 번에 이어 읽는다 */
function StackedLabel({ side }: { side: BetPick }) {
	return (
		<span className={`${styles.label} ${styles.stacked}`} role="img" aria-label={betLabel(side)}>
			<span>{BET_RATE}</span>
			<span className={styles.word}>{BET_SIDE[side]}</span>
		</span>
	);
}

/** 두 쪽에 건 사람 수와 비율 막대 */
export function BetStats({ counts }: { counts: BetCounts }) {
	return (
		<div className={styles.stats}>
			<div className={styles.sides}>
				{SIDES.map((side) => (
					<div key={side} className={`${styles.side} ${styles[side]}`}>
						<Candle level={SIDE[side].level} pop={0} small />
						<span className={styles.label}>{betLabel(side)}</span>
						<span className={styles.value}>{counts[side]}명</span>
					</div>
				))}
			</div>
			<BetBar counts={counts} />
		</div>
	);
}

interface BetChoicesProps {
	/** 지금 고른 쪽 */
	pick: BetPick | null;
	/** 이미 건 쪽. 있으면 사람 수와 비율 막대를 보여 준다 */
	saved: BetPick | null;
	counts: BetCounts;
	disabled: boolean;
	onPick: (side: BetPick) => void;
}

/** 50% 이상과 미만 중에 고르는 카드 두 장. 건 뒤에는 사람 수, 비율 막대, 내가 건 쪽을 보여 준다 */
export function BetChoices({ pick, saved, counts, disabled, onPick }: BetChoicesProps) {
	return (
		<div className={styles.stats}>
			<div className={styles.sides}>
				{SIDES.map((side) => {
					const chosen = pick === side;
					return (
						<button
							key={side}
							type="button"
							className={[styles.side, styles.choice, styles[side], chosen ? styles.chosen : "", pick && !chosen ? styles.dimmed : ""].join(" ")}
							aria-pressed={chosen}
							disabled={disabled}
							onClick={() => onPick(side)}
						>
							{saved === side && <span className={styles.mine}>내 선택</span>}
							<Candle level={SIDE[side].level} pop={chosen ? 1 : 0} small />
							{saved ? (
								<>
									<span className={styles.label}>{betLabel(side)}</span>
									<span className={styles.value}>{counts[side]}명</span>
								</>
							) : (
								<>
									<StackedLabel side={side} />
									<span className={styles.hint}>{SIDE[side].hint}</span>
								</>
							)}
						</button>
					);
				})}
				{!saved && (
					<span className={styles.versus} aria-hidden="true">
						VS
					</span>
				)}
			</div>
			{saved && <BetBar counts={counts} />}
		</div>
	);
}

/** 비율 막대. 아무도 안 걸었으면 빈 막대 */
function BetBar({ counts }: { counts: BetCounts }) {
	const pct = betPercents(counts);
	return (
		<div className={styles.bar} role="img" aria-label={`${betLabel("success")}과 ${BET_SIDE.fail} 비율 ${pct.success} 대 ${pct.fail}`}>
			<div className={styles.barSuccess} style={{ width: `${pct.success}%` }} />
			<div className={styles.barFail} style={{ width: `${pct.fail}%` }} />
		</div>
	);
}

/** 어느 쪽에 걸었는지 표시 */
export function BetPickChip({ pick }: { pick: BetPick }) {
	return <span className={`${styles.pick} ${styles[pick]}`}>{betLabel(pick)}</span>;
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
