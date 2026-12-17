import { daysLeft, SEASON_LAST_DAY } from "../../shared/day.ts";
import { PrimaryButton } from "../components/PrimaryButton.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { TopBar, TopBarText } from "../components/TopBar.tsx";
import { RELEASE_AT } from "../mock.ts";
import styles from "./Landing.module.css";

/** "2026-12-31" → "12/31" (표기만 바꾼다) */
const seasonEnd = `${Number(SEASON_LAST_DAY.slice(5, 7))}/${Number(SEASON_LAST_DAY.slice(8, 10))}`;

export function Landing() {
	return (
		<Screen label="랜딩">
			<TopBar right={<TopBarText>~ {seasonEnd}</TopBarText>} />
			<div className={styles.hero}>
				<div className={styles.badge}>2026년 남은 {daysLeft(RELEASE_AT)}일</div>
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
