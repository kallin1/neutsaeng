import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { fallbackSeed, pickFallback } from "../../copy/fallback.ts";
import { addDays, daysBetween } from "../../shared/day.ts";
import { Badge } from "../components/Badge.tsx";
import { CopyCard } from "../components/CopyCard.tsx";
import { OutlineButton } from "../components/OutlineButton.tsx";
import { PrimaryButton } from "../components/PrimaryButton.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { TopBar, TopBarText } from "../components/TopBar.tsx";
import { monthDayWeekday } from "../format.ts";
import { describeCopy, devFailYesterday, devToolsEnabled, fetchYesterdayCopy, memeOf, type CopyView } from "../copyApi.ts";
import { fetchMeView } from "../me.ts";
import { homeScenarios, roast } from "../mock.ts";
import { useMockState } from "../state.tsx";
import styles from "./Roast.module.css";

/** 화면에 그릴 날짜·목표. 서버 데이터가 없으면(로컬 예시) 시안 값. */
interface RoastDay {
	judgeDate: string;
	startDate: string;
	goal: string;
}

const MOCK_DAY: RoastDay = { judgeDate: roast.judgeDate, startDate: homeScenarios.normal.startDate, goal: "" };

/** 돌려까기 도착: 어제 판정이 실패였을 때 다음 접속에서 보여준다. */
export function Roast() {
	const { goal, setDevResult } = useMockState();
	const navigate = useNavigate();
	const [day, setDay] = useState<RoastDay | null>(null);
	const [copy, setCopy] = useState<CopyView | null>(null);
	const [loading, setLoading] = useState(true);

	// 어제 실패와 이미 본 돌려까기는 /api/me 에서, 아직 안 봤으면 /api/copy 로 받는다(사전 생성 → 없으면 생성 → 실패면 공용 문구).
	useEffect(() => {
		let alive = true;
		void (async () => {
			const r = await fetchMeView();
			if (!alive) return;
			const fail = r.ok && r.me.goal ? r.me.yesterdayFail : null;
			if (r.ok && r.me.goal && fail) {
				setDay({ judgeDate: fail.judgeDate, startDate: r.me.goal.startDate, goal: r.me.goal.text });
				const c = fail.roast ?? (await fetchYesterdayCopy());
				if (!alive) return;
				setCopy(c);
				setLoading(false);
				return;
			}
			// 운영: 어제 실패가 아니면 볼 돌려까기가 없다.
			if (!devToolsEnabled) return navigate("/home", { replace: true });
			// 로컬 예시: 개발용 사용자의 어제를 실패로 확정해 두고 받는다.
			setDay(MOCK_DAY);
			const c = await devFailYesterday(goal).then(fetchYesterdayCopy);
			if (!alive) return;
			setCopy(c);
			setLoading(false);
			setDevResult(c ? describeCopy(c) : { label: "돌려까기 요청 실패", detail: "공용 문구를 보여줘요" });
		})();
		return () => {
			alive = false;
		};
	}, [goal, navigate, setDevResult]);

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
			<CopyCard
				kind="roast"
				meme={copy ? memeOf(copy) : undefined}
				// 문구를 못 받으면(네트워크 오류) 공용 문구
				text={loading ? "돌려까기 만드는 중…" : (copy?.text ?? pickFallback("roast", fallbackSeed(day.judgeDate)))}
				// 실패한 날은 체크가 없어 한 줄 기록도 없다.
				footer={`${day.goal || goal} · 기록 없음`}
			/>
			<ScreenFooter>
				<PrimaryButton to="/home">오늘은 한다</PrimaryButton>
				{/* 실제 공유는 아직 없다. 카드 미리보기로만 이동. */}
				<OutlineButton to="/card/day">이 카드 공유하기</OutlineButton>
			</ScreenFooter>
		</Screen>
	);
}
