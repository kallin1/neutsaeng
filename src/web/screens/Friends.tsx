import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import type { FriendsView, FriendView } from "../../shared/friends.ts";
import { CandleAvatar } from "../components/CandleAvatar.tsx";
import { Card } from "../components/Card.tsx";
import { Screen } from "../components/Screen.tsx";
import { ShareGoalButton } from "../components/ShareGoalButton.tsx";
import { BackButton, TopBar } from "../components/TopBar.tsx";
import { fetchFriends, friendBetLines, friendStatus } from "../friends.ts";
import { fetchGoal } from "../goal.ts";
import { useToLogin } from "../useToLogin.ts";
import styles from "./Friends.module.css";

/** hasGoal: 내 목표가 있어야 공유할 수 있다. 확인하지 못했으면 있다고 보고, 없으면 공유할 때 서버가 알려 준다. */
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
			if (friends.ok) return setSource({ kind: "ready", view: friends.view, hasGoal: goal.ok || goal.error !== "no_goal" });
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
					{source.view.friends.length === 0 ? (
						<p className={styles.sub}>아직 아무도 없어요. 내 공유 링크를 보내 보세요.</p>
					) : (
						<Card as="section" label="친구 목록" radius="lg" padding="4px 16px" gap={0}>
							{source.view.friends.map((f) => (
								<FriendRow key={f.userId} friend={f} today={source.view.today} canShare={source.hasGoal && !f.canSeeMyGoal} />
							))}
						</Card>
					)}
				</>
			)}
		</Screen>
	);
}

/** 이름, 오늘 상태, 목표, 서로 건 쪽만 보이고 기록은 눌러서 본다. canShare: 내 목표가 있고 이 친구가 아직 못 볼 때 */
function FriendRow({ friend: f, today, canShare }: { friend: FriendView; today: string; canShare: boolean }) {
	const goal = f.visible;
	const status = goal ? friendStatus(goal, today) : null;
	const bets = friendBetLines(f);
	const body = (
		<>
			<CandleAvatar name={f.displayName} size="sm" />
			<span className={styles.info}>
				<span className={styles.nameRow}>
					<span className={styles.name}>{f.displayName}</span>
					{status && <span className={`${styles.status} ${styles[status.tone]}`}>{status.label}</span>}
				</span>
				<span className={styles.goal}>{goal ? goal.goal.text : "아직 목표를 공유하지 않았어요"}</span>
				{bets.length > 0 && (
					<span className={styles.bets}>
						{bets.map((b) => (
							<span key={b.who} className={styles.bet}>
								{b.who}{" "}
								<span className={`${styles.pick} ${b.pick === "success" ? styles.pickSuccess : styles.pickFail}`}>
									{b.pick === "success" ? "✓ 성공" : "✕ 실패"}
								</span>
							</span>
						))}
					</span>
				)}
			</span>
		</>
	);

	return (
		<div className={styles.row}>
			{goal ? (
				<Link to={`/s/${goal.shareId}`} className={styles.open}>
					{body}
					{!canShare && (
						<span className={styles.arrow} aria-hidden="true">
							›
						</span>
					)}
				</Link>
			) : (
				<div className={styles.open}>{body}</div>
			)}
			{canShare && <ShareGoalButton userId={f.userId} name={f.displayName} compact />}
		</div>
	);
}
