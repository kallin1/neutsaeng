import type { BetsOnMe } from "../../shared/bet.ts";
import type { GoalView } from "../../shared/goal.ts";
import type { AskFriendsState } from "../askFriends.ts";
import { betDeadlineNotice } from "../bet.ts";
import { AskFriends } from "./AskFriends.tsx";
import { BetCards, BetPickChip } from "./BetParts.tsx";
import { CandleAvatar } from "./CandleAvatar.tsx";
import styles from "./BetsOnMeBody.module.css";

export type BetsSource = { kind: "loading" } | { kind: "ready"; bets: BetsOnMe } | { kind: "error" };

const NO_BETS: BetsOnMe = { counts: { success: 0, fail: 0 }, bets: [] };

type Props = {
	source: BetsSource;
	today: string;
	goal: GoalView;
	/** isBetOpen 의 답 */
	betOpen: boolean;
	asking: AskFriendsState;
};

/** 나한테 건 베팅의 본문. 홈의 베팅 모달과 나한테 건 베팅 화면이 같이 쓴다 */
export function BetsOnMeBody({ source, today, goal, betOpen, asking }: Props) {
	const { counts, bets } = source.kind === "ready" ? source.bets : NO_BETS;
	const deadline = betDeadlineNotice({ open: betOpen, today, startDate: goal.startDate, betDeadlineDate: goal.betDeadlineDate });

	return (
		<div>
			<div className={styles.cards}>
				<BetCards joinedDays={goal.joinedDays} counts={counts} />
			</div>

			{source.kind === "loading" && <p className={styles.emptyText}>불러오는 중…</p>}
			{source.kind === "error" && (
				<p className={styles.emptyText} role="alert">
					베팅을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.
				</p>
			)}
			{source.kind === "ready" && bets.length === 0 && <p className={styles.emptyText}>{betOpen ? "아직 건 친구가 없어요." : "아무도 안 걸었어요."}</p>}
			{bets.length > 0 && (
				<ul className={styles.list}>
					{bets.map((b, i) => (
						<li key={i} className={styles.row}>
							<CandleAvatar name={b.name ?? "?"} size="sm" />
							<span className={styles.who}>
								{b.name ?? "탈퇴한 친구"}
								{/* 목표를 고치기 전에 건 베팅은 적중 계산에서 빠진다 */}
								{b.goalChanged && <span className={styles.changed}>목표 바뀜</span>}
							</span>
							{/* 고치기 전 목표의 참여 일수는 저장돼 있지 않다 */}
							<BetPickChip pick={b.pick} joinedDays={b.goalChanged ? null : goal.joinedDays} />
						</li>
					))}
				</ul>
			)}

			<div className={styles.deadline}>
				<p className={styles.deadlineTitle}>{deadline.title}</p>
				<p className={styles.deadlineText}>{deadline.text}</p>
			</div>

			{/* 마감 뒤에는 더 걸 수 없어 묻지 않는다 */}
			{betOpen && (
				<div className={styles.ask}>
					<AskFriends {...asking} />
				</div>
			)}
		</div>
	);
}
