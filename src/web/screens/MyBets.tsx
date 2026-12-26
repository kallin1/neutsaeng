import { useEffect, useState } from "react";
import { useNavigate, useRouteLoaderData } from "react-router";
import { isBetOpen, type BetsOnMe } from "../../shared/bet.ts";
import type { GoalView } from "../../shared/goal.ts";
import type { HomeView } from "../../shared/home.ts";
import type { AccountView } from "../../shared/me.ts";
import { useAskFriends } from "../askFriends.ts";
import { betsOnMeTitle, fetchBetsOnMe } from "../bet.ts";
import { BetsOnMeBody } from "../components/BetsOnMeBody.tsx";
import { Screen } from "../components/Screen.tsx";
import { BackButton, TopBar } from "../components/TopBar.tsx";
import { fetchHome } from "../home.ts";
import { useToLogin } from "../useToLogin.ts";
import styles from "./MyBets.module.css";

type Source =
	| { kind: "loading" }
	| { kind: "real"; home: HomeView; goal: GoalView; bets: BetsOnMe }
	| { kind: "error" };

/** 나한테 건 베팅: 친구들이 내 목표에 건 결과 목록 */
export function MyBets() {
	const navigate = useNavigate();
	const toLogin = useToLogin();
	const name = (useRouteLoaderData("session") as AccountView | undefined)?.displayName ?? "";
	const [source, setSource] = useState<Source>({ kind: "loading" });
	const askFriends = useAskFriends(source.kind === "real" ? source.goal : null, source.kind === "real" ? source.home.shareId : null);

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

	const { home, goal, bets } = source;
	const betOpen = isBetOpen({ ...goal, today: home.today, results: home.results, todayDone: home.todayCheck !== null, todayFailed: home.todayFailed });

	return (
		<Screen label="나한테 건 베팅" bar={bar}>
			<div className={styles.head}>
				<div className={styles.meta}>
					{name} · {goal.text}
				</div>
				<h1 className={styles.title}>{betsOnMeTitle(bets.counts, betOpen)}</h1>
			</div>
			<BetsOnMeBody source={{ kind: "ready", bets }} today={home.today} goal={goal} betOpen={betOpen} asking={askFriends} />
		</Screen>
	);
}
