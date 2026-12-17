import { Avatar } from "../components/Avatar.tsx";
import { PrimaryButton } from "../components/PrimaryButton.tsx";
import { RatioBar } from "../components/RatioBar.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { TextButton } from "../components/TextButton.tsx";
import { myBets } from "../mock.ts";
import { useMockState } from "../state.tsx";
import styles from "./MyBets.module.css";

const BET_LABEL = { success: "성공에 걺", fail: "실패에 걺" } as const;
const BET_TONE = { success: styles.pink, fail: styles.orange } as const;

/** 나한테 건 베팅: 친구들이 내 목표에 건 결과 목록 */
export function MyBets() {
	const { name, goal } = useMockState();
	const { success, fail } = myBets.counts;

	return (
		<Screen label="나한테 건 베팅">
			<TextButton to="/home" variant="back">
				← 홈
			</TextButton>
			<div className={styles.head}>
				<div className={styles.meta}>
					{name} · {goal}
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
					실패에 건 {fail}명이 틀렸다는 걸 보여주세요. 결과는 1/1 새벽 4시에 공개돼요.
				</p>
			</div>
			<ul className={styles.list}>
				{myBets.list.map((b) => (
					<li key={b.name} className={styles.row}>
						<Avatar name={b.name} size="xs" />
						<div className={styles.who}>
							<span className={styles.name}>{b.name}</span>
							{b.cheered && <span className={styles.cheered}>응원도 보냄</span>}
						</div>
						<span className={`${styles.chip} ${BET_TONE[b.bet]}`}>{BET_LABEL[b.bet]}</span>
					</li>
				))}
				<li className={styles.more}>외 {myBets.moreCount}명 더 보기</li>
			</ul>
			<ScreenFooter gap="sm">
				<p className={styles.notice}>
					<b>베팅은 마감됐어요</b>
					<br />
					{myBets.closedNote}
				</p>
				{/* 실제 공유는 아직 없다. 카드 미리보기로만 이동. */}
				<PrimaryButton to="/card/day">공유하기</PrimaryButton>
			</ScreenFooter>
		</Screen>
	);
}
