import { Link } from "react-router";
import { boardCells } from "../board.ts";
import { Avatar } from "../components/Avatar.tsx";
import { Card } from "../components/Card.tsx";
import type { DayState } from "../components/RecordBoard.tsx";
import { Screen } from "../components/Screen.tsx";
import { TextButton } from "../components/TextButton.tsx";
import { FRIENDS_TODAY, friends, RELEASE_DATE, type Friend } from "../mock.ts";
import { useMockState } from "../state.tsx";
import styles from "./Friends.module.css";

const DOT_TEXT: Record<DayState, string> = { success: "성공", fail: "실패", today: "오늘", left: "남음", before: "시작 전" };
const BET_LABEL = { success: "성공에 걺", fail: "실패에 걺" } as const;

export function Friends() {
	return (
		<Screen label="친구들">
			<TextButton to="/home" variant="back">
				← 홈
			</TextButton>
			<div className={styles.head}>
				<h1 className={styles.title}>친구들</h1>
				<p className={styles.sub}>응원은 하루 한 번. 베팅은 친구 기간의 절반이 지나기 전까지 한 번.</p>
			</div>
			<div className={styles.list}>
				{friends.map((f) => (
					<FriendCard key={f.id} friend={f} />
				))}
			</div>
		</Screen>
	);
}

function FriendCard({ friend: f }: { friend: Friend }) {
	const { cheered, cheer } = useMockState();
	const isCheered = cheered.has(f.id);
	const dots = boardCells({
		seasonStart: RELEASE_DATE,
		startDate: f.startDate,
		today: FRIENDS_TODAY,
		results: f.results,
		todayDone: f.todayDone,
	});

	return (
		<Card shadow="sm" padding="12px 14px" gap={10}>
			<div className={styles.row}>
				<Avatar name={f.name} size="md" />
				<div className={styles.info}>
					<div className={styles.nameRow}>
						<span className={styles.name}>{f.name}</span>
						<span className={`${styles.chip} ${styles[f.chip.tone]}`}>{f.chip.label}</span>
					</div>
					<div className={styles.goalRow}>
						<span className={styles.goal}>{f.goal}</span>
						<span className={styles.dots} role="img" aria-label={`진행: ${dots.map((d) => DOT_TEXT[d.state]).join(", ")}`}>
							{dots.map((d) => (
								<span key={d.date} className={`${styles.dot} ${styles[d.state]}`} />
							))}
						</span>
					</div>
				</div>
			</div>
			<div className={styles.actions}>
				<button
					type="button"
					className={`${styles.action} ${isCheered ? styles.cheered : styles.cheer}`}
					aria-pressed={isCheered}
					disabled={isCheered}
					onClick={() => cheer(f.id)}
				>
					{isCheered ? "응원 보냄" : "응원하기"}
				</button>
				<Link to={`/s/${f.id}`} className={`${styles.action} ${f.myBet ? styles.betDone : styles.betOpen}`}>
					{f.myBet ? `${BET_LABEL[f.myBet]} ›` : "목표 보기 ›"}
				</Link>
			</div>
		</Card>
	);
}
