import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { fallbackSeed, pickFallback } from "../../copy/fallback.ts";
import { addDays, daysBetween } from "../../shared/day.ts";
import { Badge } from "../components/Badge.tsx";
import { CopyCard } from "../components/CopyCard.tsx";
import { OutlineButton } from "../components/OutlineButton.tsx";
import { PrimaryButton } from "../components/PrimaryButton.tsx";
import { RevealCard } from "../components/RevealCard.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { TopBar, TopBarText } from "../components/TopBar.tsx";
import { monthDayWeekday } from "../format.ts";
import { fetchYesterdayCopy, memeOf, type CopyView } from "../copyApi.ts";
import { fetchHome } from "../home.ts";
import { isRevealed, markRevealed } from "../reveal.ts";
import styles from "./Roast.module.css";

/** 화면에 그릴 날짜·목표 */
interface RoastDay {
	judgeDate: string;
	startDate: string;
	goal: string;
}

/** 돌려까기 도착: 어제 판정이 실패였을 때 다음 접속에서 보여준다. */
export function Roast() {
	const navigate = useNavigate();
	const [day, setDay] = useState<RoastDay | null>(null);
	const [copy, setCopy] = useState<CopyView | null>(null);
	const [loading, setLoading] = useState(true);
	const [revealed, setRevealed] = useState(false);

	// 어제 실패와 이미 본 돌려까기는 /api/home 에서, 아직 안 봤으면 /api/copy 로 받는다(사전 생성 → 없으면 생성 → 실패면 공용 문구).
	useEffect(() => {
		let alive = true;
		void (async () => {
			const r = await fetchHome();
			if (!alive) return;
			const fail = r.ok && r.home.goal ? r.home.yesterdayFail : null;
			if (r.ok && r.home.goal && fail) {
				setDay({ judgeDate: fail.judgeDate, startDate: r.home.goal.startDate, goal: r.home.goal.text });
				setRevealed(isRevealed("roast", fail.judgeDate));
				const c = fail.roast ?? (await fetchYesterdayCopy());
				if (!alive) return;
				setCopy(c);
				setLoading(false);
				return;
			}
			if (!r.ok && r.error === "unauthorized") return navigate("/login");
			// 어제 실패가 아니면 볼 돌려까기가 없다.
			navigate("/home", { replace: true });
		})();
		return () => {
			alive = false;
		};
	}, [navigate]);

	if (!day) return <Screen label="돌려까기 도착">{null}</Screen>;
	const today = addDays(day.judgeDate, 1);
	const dayIndex = daysBetween(day.startDate, day.judgeDate) + 1;

	return (
		<Screen label="돌려까기 도착">
			<TopBar right={<TopBarText>{monthDayWeekday(today)}</TopBarText>} />
			<div className={styles.head}>
				<Badge tone="orange" size="sm">
					새벽 4시, 판정 나옴
				</Badge>
				<div className={styles.title}>DAY {dayIndex}는 실패예요</div>
			</div>
			<RevealCard
				kind="roast"
				ready={!loading}
				revealed={revealed}
				onReveal={() => {
					markRevealed("roast", day.judgeDate);
					setRevealed(true);
				}}
			>
				<CopyCard
					kind="roast"
					meme={copy ? memeOf(copy) : undefined}
					// 문구를 못 받으면(네트워크 오류) 공용 문구
					text={loading ? "돌려까기 만드는 중…" : (copy?.text ?? pickFallback("roast", fallbackSeed(day.judgeDate)))}
					// 실패한 날은 체크가 없어 한 줄 기록도 없다.
					footer={`${day.goal} · 기록 없음`}
				/>
			</RevealCard>
			<ScreenFooter>
				<PrimaryButton to="/home">오늘은 한다</PrimaryButton>
				{/* 실제 공유는 아직 없다. 카드 미리보기로만 이동. */}
				<OutlineButton to="/card/day">이 카드 공유하기</OutlineButton>
			</ScreenFooter>
		</Screen>
	);
}
