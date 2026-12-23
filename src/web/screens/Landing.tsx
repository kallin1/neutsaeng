import { daysLeft, SEASON_LAST_DAY } from "../../shared/day.ts";
import { PrimaryButton } from "../components/PrimaryButton.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { TopBar, TopBarText } from "../components/TopBar.tsx";
import { monthDay } from "../format.ts";
import styles from "./Landing.module.css";


export function Landing() {
	// 로그인 전이라 서버 판정일이 없다. 기기 시각으로 세되 날짜 계산은 day.ts 로 한다.
	const left = daysLeft(new Date());
	return (
		<Screen label="랜딩">
			<TopBar right={<TopBarText>~ {monthDay(SEASON_LAST_DAY)}</TopBarText>} />
			<div className={styles.hero}>
				<div className={styles.badge}>2026년 남은 {left}일</div>
				<h1 className={styles.title}>
					다 울었니?
					<br />
					이제 할 일을
					<br />
					하자
				</h1>
				<p className={styles.lead}>
					어차피 장기는 못 하잖아.
					<br />
					2026년 남은 열흘, 지금 들어와도 안 늦음.
				</p>
			</div>
			<ScreenFooter>
				<PrimaryButton to="/login">목표 정하기</PrimaryButton>
				<div className={styles.note}>늦었다고 생각할 때가 진짜 늦었다. 그러니까 지금 해라.</div>
			</ScreenFooter>
		</Screen>
	);
}
