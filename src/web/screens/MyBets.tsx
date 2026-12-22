import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import type { BetOnMe, BetsOnMe } from "../../shared/bet.ts";
import type { GoalView } from "../../shared/goal.ts";
import type { MeView } from "../../shared/me.ts";
import { betDeadlineDayNumber, betDeadlineText, fetchBetsOnMe, isBetOpen } from "../bet.ts";
import { Avatar } from "../components/Avatar.tsx";
import { PrimaryButton } from "../components/PrimaryButton.tsx";
import { RatioBar } from "../components/RatioBar.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { TextButton } from "../components/TextButton.tsx";
import { devToolsEnabled } from "../copyApi.ts";
import { fetchMeView } from "../me.ts";
import { myBets } from "../mock.ts";
import { useMockState } from "../state.tsx";
import styles from "./MyBets.module.css";

const BET_LABEL = { success: "성공에 걺", fail: "실패에 걺" } as const;
const BET_TONE = { success: styles.pink, fail: styles.orange } as const;

type Source =
	| { kind: "loading" }
	| { kind: "real"; me: MeView; goal: GoalView; bets: BetsOnMe }
	| { kind: "mock" }
	| { kind: "error" };

interface BetsPage {
	name: string;
	goal: string;
	counts: BetsOnMe["counts"];
	bets: readonly BetOnMe[];
	deadline: { title: string; text: string };
}

/** 나한테 건 베팅: 친구들이 내 목표에 건 결과 목록. 로컬 개발에서 목표가 없으면 시안 예시로 그린다. */
export function MyBets() {
	const navigate = useNavigate();
	const mock = useMockState();
	const [source, setSource] = useState<Source>({ kind: "loading" });

	useEffect(() => {
		let alive = true;
		void Promise.all([fetchMeView(), fetchBetsOnMe()]).then(([me, bets]) => {
			if (!alive) return;
			if (me.ok && me.me.goal && bets.ok) return setSource({ kind: "real", me: me.me, goal: me.me.goal, bets: bets.bets });
			if (devToolsEnabled) return setSource({ kind: "mock" });
			if (me.ok && !me.me.goal) return navigate("/goal", { replace: true });
			if ((!me.ok && me.error === "unauthorized") || (!bets.ok && bets.error === "unauthorized")) return navigate("/login");
			setSource({ kind: "error" });
		});
		return () => {
			alive = false;
		};
	}, [navigate]);

	if (source.kind === "loading") return <Screen label="나한테 건 베팅">{null}</Screen>;
	if (source.kind === "error") {
		return (
			<Screen label="나한테 건 베팅">
				<TextButton to="/home" variant="back">
					← 홈
				</TextButton>
				<p className={styles.error} role="alert">
					베팅을 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.
				</p>
			</Screen>
		);
	}

	const page: BetsPage = source.kind === "real" ? realPage(source.me, source.goal, source.bets) : mockPage(mock.name, mock.goal);
	const { success, fail } = page.counts;

	return (
		<Screen label="나한테 건 베팅">
			<TextButton to="/home" variant="back">
				← 홈
			</TextButton>
			<div className={styles.head}>
				<div className={styles.meta}>
					{page.name} · {page.goal}
				</div>
				<h1 className={styles.title}>나한테 이렇게 걸었어요</h1>
			</div>
			<div className={styles.stats}>
				<div className={styles.counts}>
					<div className={`${styles.count} ${styles.successText}`}>성공 {success}</div>
					<div className={`${styles.count} ${styles.failText}`}>실패 {fail}</div>
				</div>
				<RatioBar success={success} fail={fail} size="lg" />
				<p className={styles.note}>
					{fail > 0 && `실패에 건 ${fail}명이 틀렸다는 걸 보여주세요. `}결과는 1/1 새벽 4시에 공개돼요.
				</p>
			</div>
			<ul className={styles.list}>
				{page.bets.map((b, i) => (
					<li key={i} className={`${styles.row} ${b.goalChanged ? styles.changedRow : ""}`}>
						<Avatar name={b.name ?? "?"} size="xs" />
						<div className={styles.who}>
							<span className={styles.name}>{b.name ?? "탈퇴한 친구"}</span>
							{/* 목표를 고치기 전에 건 베팅은 적중 계산에서 빠진다. */}
							{b.goalChanged && <span className={styles.changed}>목표 바뀜</span>}
						</div>
						<span className={`${styles.chip} ${BET_TONE[b.pick]}`}>{BET_LABEL[b.pick]}</span>
					</li>
				))}
				{page.bets.length === 0 && <li className={styles.empty}>아직 건 친구가 없어요.</li>}
			</ul>
			<ScreenFooter gap="sm">
				<p className={styles.notice}>
					<b>{page.deadline.title}</b>
					<br />
					{page.deadline.text}
				</p>
				{/* 실제 공유는 아직 없다. 카드 미리보기로만 이동. */}
				<PrimaryButton to="/card/day">공유하기</PrimaryButton>
			</ScreenFooter>
		</Screen>
	);
}

function realPage(me: MeView, goal: GoalView, bets: BetsOnMe): BetsPage {
	return {
		name: me.user.displayName,
		goal: goal.text,
		counts: bets.counts,
		bets: bets.bets,
		deadline: deadlineNotice(me.today, goal.startDate, goal.betDeadlineDate),
	};
}

function mockPage(name: string, goal: string): BetsPage {
	return {
		name,
		goal,
		counts: myBets.counts,
		bets: myBets.list,
		deadline: { title: "베팅은 마감됐어요", text: myBets.closedNote },
	};
}

/** 베팅 마감 안내. 마감 판단은 서버가 준 오늘 판정일로 한다. */
function deadlineNotice(today: string, startDate: string, betDeadlineDate: string | null): BetsPage["deadline"] {
	if (betDeadlineDate === null) return { title: "베팅이 없어요", text: "참여 기간이 하루라 베팅을 받지 않아요." };
	const day = betDeadlineDayNumber(startDate, betDeadlineDate);
	const at = betDeadlineText(betDeadlineDate);
	if (isBetOpen(today, betDeadlineDate)) {
		return { title: `베팅은 ${at}에 마감돼요`, text: `내 ${day}일째 판정까지 친구들이 걸거나 바꿀 수 있어요.` };
	}
	return { title: "베팅은 마감됐어요", text: `내 ${day}일째 판정(${at})까지만 걸 수 있었어요.` };
}
