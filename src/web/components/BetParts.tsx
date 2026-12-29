import { betLabel, type BetPick } from "../../shared/bet.ts";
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

interface BetChoice {
	/** 지금 고른 쪽 */
	pick: BetPick | null;
	/** 이미 건 쪽. 있으면 바꿀 수 없어 버튼 대신 표시만 한다 */
	saved: BetPick | null;
	disabled: boolean;
	onPick: (side: BetPick) => void;
}

/** 이상과 미만 카드 두 장. joinedDays 는 목표 주인의 참여 일수. choice 가 있으면 걸기 전까지 눌러서 고르고, 그동안은 사람 수와 비율을 보여 주지 않는다 */
export function BetCards({ joinedDays, counts, choice }: { joinedDays: number; counts: BetCounts; choice?: BetChoice }) {
	const showCounts = !choice || choice.saved !== null;
	return (
		<div className={styles.cards}>
			<div className={styles.sides}>
				{SIDES.map((side) => (
					<BetCard key={side} side={side} label={betLabel(side, joinedDays)} count={showCounts ? counts[side] : null} choice={choice} />
				))}
				{!showCounts && (
					<span className={styles.versus} aria-hidden="true">
						VS
					</span>
				)}
			</div>
			{showCounts && <BetBar joinedDays={joinedDays} counts={counts} />}
		</div>
	);
}

/** count 가 null 이면 걸기 전 */
function BetCard({ side, label, count, choice }: { side: BetPick; label: string; count: number | null; choice?: BetChoice }) {
	const chosen = (choice?.saved ?? choice?.pick) === side;
	const body = (
		<>
			<Candle level={SIDE[side].level} pop={chosen ? 1 : 0} size="sm" />
			{count === null ? (
				<>
					<span className={`${styles.label} ${styles.word}`}>{label}</span>
					<span className={styles.hint}>{SIDE[side].hint}</span>
				</>
			) : (
				<>
					<span className={styles.label}>{label}</span>
					<span className={styles.value}>{count}명</span>
				</>
			)}
		</>
	);
	if (!choice) return <div className={`${styles.side} ${styles[side]}`}>{body}</div>;
	if (choice.saved) {
		return (
			<div className={[styles.side, styles[side], chosen ? styles.chosen : styles.dimmed].join(" ")}>
				{chosen && <span className={styles.mine}>내 선택</span>}
				{body}
			</div>
		);
	}
	return (
		<button
			type="button"
			className={[styles.side, styles.choice, styles[side], chosen ? styles.chosen : "", choice.pick && !chosen ? styles.dimmed : ""].join(" ")}
			aria-pressed={chosen}
			disabled={choice.disabled}
			onClick={() => choice.onPick(side)}
		>
			{body}
		</button>
	);
}

/** 비율 막대. 아무도 안 걸었으면 빈 막대. 친구 화면에서는 링크 안에 들어가 span 으로 그린다 */
export function BetBar({ joinedDays, counts }: { joinedDays: number; counts: BetCounts }) {
	const pct = betPercents(counts);
	return (
		<span className={styles.bar} role="img" aria-label={`${betLabel("success", joinedDays)}과 ${betLabel("fail", joinedDays)} 비율 ${pct.success} 대 ${pct.fail}`}>
			<span className={styles.barSuccess} style={{ width: `${pct.success}%` }} />
			<span className={styles.barFail} style={{ width: `${pct.fail}%` }} />
		</span>
	);
}

/** 어느 쪽에 걸었는지 표시. joinedDays 를 모르면 null */
export function BetPickChip({ pick, joinedDays }: { pick: BetPick; joinedDays: number | null }) {
	return <span className={`${styles.pick} ${styles[pick]}`}>{betLabel(pick, joinedDays)}</span>;
}
