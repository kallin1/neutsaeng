import { useEffect, useState } from "react";
import { useNavigate, useRouteLoaderData } from "react-router";
import type { BetOnMe, BetsOnMe } from "../../shared/bet.ts";
import type { GoalView } from "../../shared/goal.ts";
import type { HomeView } from "../../shared/home.ts";
import type { AccountView } from "../../shared/me.ts";
import { useAskFriends } from "../askFriends.ts";
import { betDeadlineNotice, fetchBetsOnMe, isBetOpen } from "../bet.ts";
import { AskFriendsButton } from "../components/AskFriendsButton.tsx";
import { Avatar } from "../components/Avatar.tsx";
import { BetDeadlineBox, BetPickChip, BetStats } from "../components/BetParts.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { BackButton, TopBar } from "../components/TopBar.tsx";
import { fetchHome } from "../home.ts";
import { useToLogin } from "../useToLogin.ts";
import styles from "./MyBets.module.css";

type Source =
	| { kind: "loading" }
	| { kind: "real"; home: HomeView; goal: GoalView; bets: BetsOnMe }
	| { kind: "error" };

interface BetsPage {
	name: string;
	goal: string;
	counts: BetsOnMe["counts"];
	bets: readonly BetOnMe[];
	deadline: { title: string; text: string };
}

/** 나한테 건 베팅: 친구들이 내 목표에 건 결과 목록 */
export function MyBets() {
	const navigate = useNavigate();
	const toLogin = useToLogin();
	const name = (useRouteLoaderData("session") as AccountView | undefined)?.displayName ?? "";
	const [source, setSource] = useState<Source>({ kind: "loading" });
	const askFriends = useAskFriends(source.kind === "real" ? source.goal.text : "", source.kind === "real" ? source.home.shareId : null);

	useEffect(() => {
		let alive = true;
		void Promise.all([fetchHome(), fetchBetsOnMe()]).then(([home, bets]) => {
			if (!alive) return;
			if (home.ok && home.home.goal && bets.ok) return setSource({ kind: "real", home: home.home, goal: home.home.goal, bets: bets.bets });
			if (home.ok && !home.home.goal) return navigate("/goal", { replace: true });
			if ((!home.ok && home.error === "unauthorized") || (!bets.ok && bets.error === "unauthorized")) return toLogin();
			setSource({ kind: "error" });
		});
		return () => {
			alive = false;
		};
	}, [navigate, toLogin]);

	const bar = <TopBar left={<BackButton fallback="/home" />} />;
	if (source.kind === "loading") return <Screen label="나한테 건 베팅" bar={bar}>{null}</Screen>;
	if (source.kind === "error") {
		return (
			<Screen label="나한테 건 베팅" bar={bar}>
				<p className={styles.error} role="alert">
					베팅을 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.
				</p>
			</Screen>
		);
	}

	const page = realPage(name, source.home, source.goal, source.bets);
	const { fail } = page.counts;
	const { betDeadlineDate } = source.goal;
	// 마감 뒤에는 더 걸 수 없어 묻지 않는다
	const canAsk = betDeadlineDate !== null && isBetOpen(source.home.today, betDeadlineDate);

	return (
		<Screen label="나한테 건 베팅" bar={bar}>
			<div className={styles.head}>
				<div className={styles.meta}>
					{page.name} · {page.goal}
				</div>
				<h1 className={styles.title}>나한테 이렇게 걸었어요</h1>
			</div>
			<div className={styles.stats}>
				<BetStats counts={page.counts} />
				<p className={styles.note}>
					{fail > 0 && `실패에 건 ${fail}명이 틀렸다는 걸 보여주세요. `}결과는 1/1 새벽 4시에 공개돼요.
				</p>
			</div>
			<ul className={styles.list}>
				{page.bets.map((b, i) => (
					<li key={i} className={styles.row}>
						<Avatar name={b.name ?? "?"} size="xs" />
						<div className={styles.who}>
							<span className={styles.name}>{b.name ?? "탈퇴한 친구"}</span>
							{/* 목표를 고치기 전에 건 베팅은 적중 계산에서 빠진다. */}
							{b.goalChanged && <span className={styles.changed}>목표 바뀜</span>}
						</div>
						<BetPickChip pick={b.pick} />
					</li>
				))}
				{page.bets.length === 0 && <li className={styles.empty}>아직 건 친구가 없어요.</li>}
			</ul>
			<ScreenFooter gap="sm">
				<BetDeadlineBox {...page.deadline} />
				{canAsk && askFriends.ask && <AskFriendsButton onClick={askFriends.ask} />}
				{askFriends.notice && (
					<p className={styles.shareNotice} role="status">
						{askFriends.notice}
					</p>
				)}
			</ScreenFooter>
		</Screen>
	);
}

function realPage(name: string, home: HomeView, goal: GoalView, bets: BetsOnMe): BetsPage {
	return {
		name,
		goal: goal.text,
		counts: bets.counts,
		bets: bets.bets,
		deadline: betDeadlineNotice(home.today, goal.startDate, goal.betDeadlineDate),
	};
}
