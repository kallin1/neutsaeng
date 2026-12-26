import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { boardStartOf } from "../../shared/day.ts";
import type { FriendsView, FriendView } from "../../shared/friends.ts";
import { boardCells } from "../board.ts";
import { BetPickChip } from "../components/BetParts.tsx";
import { CandleAvatar } from "../components/CandleAvatar.tsx";
import { Card } from "../components/Card.tsx";
import { OutlineButton } from "../components/OutlineButton.tsx";
import type { DayState } from "../components/RecordBoard.tsx";
import { Screen } from "../components/Screen.tsx";
import { ShareGoalButton } from "../components/ShareGoalButton.tsx";
import { BackButton, TopBar } from "../components/TopBar.tsx";
import { fetchFriends, friendStatus } from "../friends.ts";
import { fetchGoal } from "../goal.ts";
import { useToLogin } from "../useToLogin.ts";
import styles from "./Friends.module.css";

const DOT_TEXT: Record<DayState, string> = { success: "성공", fail: "실패", today: "오늘", left: "남음", before: "시작 전" };

/** hasGoal: 내 목표가 있어야 공유할 수 있다. */
type Source =
	| { kind: "loading" }
	| { kind: "ready"; view: FriendsView; hasGoal: boolean }
	| { kind: "error" };

/** 친구들: 공유 링크로 오간 사람(내가 목표를 볼 수 있는 사람과 나에게 베팅한 사람) */
export function Friends() {
	const toLogin = useToLogin();
	const [source, setSource] = useState<Source>({ kind: "loading" });

	useEffect(() => {
		let alive = true;
		void Promise.all([fetchFriends(), fetchGoal()]).then(([friends, goal]) => {
			if (!alive) return;
			if (friends.ok) return setSource({ kind: "ready", view: friends.view, hasGoal: goal.ok });
			if (friends.error === "unauthorized") return toLogin();
			setSource({ kind: "error" });
		});
		return () => {
			alive = false;
		};
	}, [toLogin]);

	return (
		<Screen label="친구들" bar={<TopBar left={<BackButton fallback="/home" />} />}>
			<div className={styles.head}>
				<h1 className={styles.title}>친구들</h1>
				<p className={styles.sub}>공유 링크로 오간 사람들. 베팅은 그 사람의 베팅 마감 전까지 바꿀 수 있어요.</p>
			</div>
			{source.kind === "error" && (
				<p className={styles.notice} role="alert">
					친구 목록을 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.
				</p>
			)}
			{source.kind === "ready" && (
				<>
					{!source.hasGoal && source.view.friends.length > 0 && (
						<p className={styles.sub}>목표를 등록하면 친구에게 바로 공유할 수 있어요.</p>
					)}
					<div className={styles.list}>
						{source.view.friends.map((f) => (
							<FriendCard key={f.userId} friend={f} today={source.view.today} canShare={source.hasGoal && !f.canSeeMyGoal} />
						))}
						{source.view.friends.length === 0 && <p className={styles.sub}>아직 아무도 없어요. 내 공유 링크를 보내 보세요.</p>}
					</div>
				</>
			)}
		</Screen>
	);
}

/** canShare: 내 목표가 있고 이 친구가 아직 못 볼 때 */
function FriendCard({ friend: f, today, canShare }: { friend: FriendView; today: string; canShare: boolean }) {
	const goal = f.visible;
	const status = goal ? friendStatus(goal, today) : null;
	const dots = goal
		? boardCells({
				seasonStart: boardStartOf(goal.goal.startDate),
				startDate: goal.goal.startDate,
				today,
				results: goal.results,
				todayDone: goal.todayDone,
			})
		: [];

	return (
		<Card padding="12px 14px" gap={10}>
			<div className={styles.row}>
				<CandleAvatar name={f.displayName} />
				<div className={styles.info}>
					<div className={styles.nameRow}>
						<span className={styles.name}>{f.displayName}</span>
						{status && <span className={`${styles.chip} ${styles[status.tone]}`}>{status.label}</span>}
					</div>
					{goal ? (
						<div className={styles.goalRow}>
							<span className={styles.goal}>{goal.goal.text}</span>
							<span className={styles.dots} role="img" aria-label={`진행: ${dots.map((d) => DOT_TEXT[d.state]).join(", ")}`}>
								{dots.map((d) => (
									<span key={d.date} className={`${styles.dot} ${styles[d.state]}`} />
								))}
							</span>
						</div>
					) : (
						<span className={styles.hidden}>목표는 아직 볼 수 없어요</span>
					)}
					{f.theirBet && (
						<span className={styles.theirBet}>
							나한테 <BetPickChip pick={f.theirBet} />
						</span>
					)}
				</div>
			</div>
			{goal &&
				(goal.myBet ? (
					<OutlineButton to={`/s/${goal.shareId}`}>
						내가 <BetPickChip pick={goal.myBet} /> ›
					</OutlineButton>
				) : (
					<Link to={`/s/${goal.shareId}`} className={styles.betOpen}>
						목표 보기 ›
					</Link>
				))}
			{canShare && <ShareGoalButton userId={f.userId} name={f.displayName} />}
		</Card>
	);
}
