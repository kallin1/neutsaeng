import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { betLabel, isBetOpen } from "../../shared/bet.ts";
import { joinedDaysOf } from "../../shared/goal.ts";
import type { FriendsView, FriendView } from "../../shared/friends.ts";
import type { GoalView } from "../../shared/goal.ts";
import type { HomeView } from "../../shared/home.ts";
import { useAskFriends } from "../askFriends.ts";
import { bettorsTitle } from "../bet.ts";
import { AskFriends } from "../components/AskFriends.tsx";
import { BetBar } from "../components/BetParts.tsx";
import { CandleAvatar } from "../components/CandleAvatar.tsx";
import { Card } from "../components/Card.tsx";
import { Screen } from "../components/Screen.tsx";
import { ShareGoalButton } from "../components/ShareGoalButton.tsx";
import { BackButton, TopBar } from "../components/TopBar.tsx";
import { fetchFriends } from "../friends.ts";
import { fetchHome } from "../home.ts";
import { useToLogin } from "../useToLogin.ts";
import styles from "./Friends.module.css";

/** home: 나한테 건 베팅과 내 목표. 받지 못했으면 null */
type Source =
	| { kind: "loading" }
	| { kind: "ready"; view: FriendsView; home: HomeView | null }
	| { kind: "error" };

/** 친구들: 나한테 건 베팅과, 공유 링크로 오간 사람(내가 목표를 볼 수 있는 사람과 나에게 베팅한 사람) */
export function Friends() {
	const toLogin = useToLogin();
	const [source, setSource] = useState<Source>({ kind: "loading" });

	useEffect(() => {
		let alive = true;
		void Promise.all([fetchFriends(), fetchHome()]).then(([friends, home]) => {
			if (!alive) return;
			if (friends.ok) return setSource({ kind: "ready", view: friends.view, home: home.ok ? home.home : null });
			if (friends.error === "unauthorized") return toLogin();
			setSource({ kind: "error" });
		});
		return () => {
			alive = false;
		};
	}, [toLogin]);

	const home = source.kind === "ready" ? source.home : null;
	// 내 목표가 있어야 공유할 수 있다. 확인하지 못했으면 있다고 보고, 없으면 공유할 때 서버가 알려 준다
	const hasGoal = home === null || home.goal !== null;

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
					{home?.goal && home.goal.joinedDays > 1 && <MyGoalBets home={home} goal={home.goal} />}
					{home === null && (
						<p className={styles.notice} role="alert">
							나한테 건 베팅을 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.
						</p>
					)}
					{!hasGoal && source.view.friends.length > 0 && (
						<p className={styles.sub}>목표를 등록하면 친구에게 바로 공유할 수 있어요.</p>
					)}
					{source.view.friends.length === 0 ? (
						<p className={styles.sub}>아직 아무도 없어요. 내 공유 링크를 보내 보세요.</p>
					) : (
						<Card as="section" label="친구 목록" radius="lg" padding="4px 16px" gap={0}>
							{source.view.friends.map((f) => (
								<FriendRow key={f.userId} friend={f} canShare={hasGoal && !f.canSeeMyGoal} />
							))}
						</Card>
					)}
				</>
			)}
		</Screen>
	);
}

/** 나한테 건 베팅 요약. 누가 어느 쪽에 걸었는지는 눌러서 본다(/bets) */
function MyGoalBets({ home, goal }: { home: HomeView; goal: GoalView }) {
	const askFriends = useAskFriends(goal, home.shareId);
	const { betCounts: counts } = home;
	const { joinedDays } = goal;
	const open = isBetOpen({ ...goal, today: home.today, results: home.results, todayDone: home.todayCheck !== null, todayFailed: home.todayFailed });

	return (
		<Card as="section" label="나한테 건 베팅" radius="lg" padding="16px" gap={14}>
			<Link to="/bets" className={styles.bets}>
				<span className={styles.betsHead}>
					<span className={styles.betsLabel}>나한테 건 베팅</span>
					<span className={styles.betsMeta}>{!open && "마감됨 "}›</span>
				</span>
				<span className={styles.betsTitle}>{bettorsTitle(counts, open)}</span>
				{counts.success + counts.fail > 0 && (
					<>
						<BetBar joinedDays={joinedDays} counts={counts} />
						<span className={styles.betsSides}>
							<span className={styles.pink}>
								{betLabel("success", joinedDays)} {counts.success}명
							</span>
							<span className={styles.orange}>
								{betLabel("fail", joinedDays)} {counts.fail}명
							</span>
						</span>
					</>
				)}
			</Link>
			{/* 닫힌 뒤에는 더 걸 수 없어 묻지 않는다 */}
			{open && <AskFriends {...askFriends} />}
		</Card>
	);
}

/** 이름, 오늘 완료 표시, 목표, 내가 건 쪽만 보이고 기록은 눌러서 본다. 나에게 건 쪽은 위의 나한테 건 베팅에 있다. canShare: 내 목표가 있고 이 친구가 아직 못 볼 때 */
function FriendRow({ friend: f, canShare }: { friend: FriendView; canShare: boolean }) {
	const goal = f.visible;
	const myBet = goal?.myBet && betLabel(goal.myBet, joinedDaysOf(goal.goal));
	const body = (
		<>
			<CandleAvatar name={f.displayName} size="sm" />
			<span className={styles.info}>
				<span className={styles.nameRow}>
					<span className={styles.name}>{f.displayName}</span>
					{goal?.todayDone && (
						<span className={styles.done} role="img" aria-label="오늘 완료">
							✓
						</span>
					)}
				</span>
				<span className={styles.goal}>{goal ? goal.goal.text : "아직 목표를 공유하지 않았어요"}</span>
			</span>
			{myBet && (
				<span className={`${styles.bet} ${goal.myBet === "success" ? styles.pink : styles.orange}`} role="img" aria-label={`내 베팅 ${myBet}`}>
					{myBet}
				</span>
			)}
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
