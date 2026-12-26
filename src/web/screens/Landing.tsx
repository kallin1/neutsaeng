import { daysLeft, isServiceOpen, judgeDateOf } from "../../shared/day.ts";
import { Candle } from "../components/Candle.tsx";
import { PrimaryButton } from "../components/PrimaryButton.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { seasonDday } from "../format.ts";
import { Logo } from "../components/Logo.tsx";
import styles from "./Landing.module.css";

export function Landing() {
	// 로그인 전이라 서버 판정일이 없다. 기기 시각으로 세되 날짜 계산은 day.ts 로 한다.
	const now = new Date();
	const left = daysLeft(now);
	const over = left === 0;
	// 안내만 기기 시각으로 바꾼다. 가입을 실제로 막는 건 서버다(src/worker/beta.ts).
	const open = isServiceOpen(now);
	return (
		<Screen label="랜딩">
			<header className={styles.header}>
				<Logo className={styles.brand} />
				<span className={styles.dday}>{seasonDday(judgeDateOf(now))}</span>
			</header>
			<div className={styles.hero}>
				<Candle level={2} pop={0} />
				<div className={styles.badge}>{over ? "올해 챌린지 끝" : `2027년까지 D-${left}`}</div>
				<h1 className={styles.title}>
					다 놀았니?
					<br />
					이제 <span className={styles.em}>할 일</span>을 하자
				</h1>
				<p className={styles.lead}>
					2026년을 낭비한 것 같다고요?
					<br />
					{!over && (
						<>
							당신에겐 아직 시간이 있습니다.
							<br />
						</>
					)}
					목표 달성한 기록을 저장하고 리포트로 보여드려요.
				</p>
			</div>
			<ScreenFooter>
				<PrimaryButton to="/login">목표 정하기</PrimaryButton>
				<div className={styles.note}>
					{open ? "늦었다고 생각할 때가 진짜 늦었다. 그러니까 지금 해라." : "12/26 정식 오픈. 지금은 초대받은 사람만 시작할 수 있어요."}
				</div>
			</ScreenFooter>
		</Screen>
	);
}
