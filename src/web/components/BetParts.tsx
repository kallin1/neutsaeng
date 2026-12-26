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

interface BetChoice {
	/** 지금 고른 쪽 */
	pick: BetPick | null;
	/** 이미 건 쪽 */
	saved: BetPick | null;
	disabled: boolean;
	onPick: (side: BetPick) => void;
}

/** 2/3 이상과 미만 카드 두 장. choice 가 있으면 눌러서 고르고, 걸기 전에는 사람 수와 비율을 보여 주지 않는다 */
export function BetCards({ counts, choice }: { counts: BetCounts; choice?: BetChoice }) {
	const showCounts = !choice || choice.saved !== null;
	return (
		<div className={styles.cards}>
			<div className={styles.sides}>
				{SIDES.map((side) => (
					<BetCard key={side} side={side} count={showCounts ? counts[side] : null} choice={choice} />
				))}
				{!showCounts && (
					<span className={styles.versus} aria-hidden="true">
						VS
					</span>
				)}
			</div>
			{showCounts && <BetBar counts={counts} />}
		</div>
	);
}

/** count 가 null 이면 걸기 전 */
function BetCard({ side, count, choice }: { side: BetPick; count: number | null; choice?: BetChoice }) {
	const chosen = choice?.pick === side;
	const body = (
		<>
			<Candle level={SIDE[side].level} pop={chosen ? 1 : 0} small />
			{count === null ? (
				<>
					<StackedLabel side={side} />
					<span className={styles.hint}>{SIDE[side].hint}</span>
				</>
			) : (
				<>
					<span className={styles.label}>{betLabel(side)}</span>
					<span className={styles.value}>{count}명</span>
				</>
			)}
		</>
	);
	if (!choice) return <div className={`${styles.side} ${styles[side]}`}>{body}</div>;
	return (
		<button
			type="button"
			className={[styles.side, styles.choice, styles[side], chosen ? styles.chosen : "", choice.pick && !chosen ? styles.dimmed : ""].join(" ")}
			aria-pressed={chosen}
			disabled={choice.disabled}
			onClick={() => choice.onPick(side)}
		>
			{choice.saved === side && <span className={styles.mine}>내 선택</span>}
			{body}
		</button>
	);
}

/** 비율 막대. 아무도 안 걸었으면 빈 막대. 홈에서는 버튼 안에 들어가 span 으로 그린다 */
export function BetBar({ counts }: { counts: BetCounts }) {
	const pct = betPercents(counts);
	return (
		<span className={styles.bar} role="img" aria-label={`${betLabel("success")}과 ${BET_SIDE.fail} 비율 ${pct.success} 대 ${pct.fail}`}>
			<span className={styles.barSuccess} style={{ width: `${pct.success}%` }} />
			<span className={styles.barFail} style={{ width: `${pct.fail}%` }} />
		</span>
	);
}

/** 어느 쪽에 걸었는지 표시 */
export function BetPickChip({ pick }: { pick: BetPick }) {
	return <span className={`${styles.pick} ${styles[pick]}`}>{betLabel(pick)}</span>;
}
