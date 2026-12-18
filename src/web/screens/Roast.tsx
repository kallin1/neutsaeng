import { useEffect, useState } from "react";
import { addDays, daysBetween } from "../../shared/day.ts";
import { Badge } from "../components/Badge.tsx";
import { CopyCard } from "../components/CopyCard.tsx";
import { OutlineButton } from "../components/OutlineButton.tsx";
import { PrimaryButton } from "../components/PrimaryButton.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { TopBar, TopBarText } from "../components/TopBar.tsx";
import { monthDayWeekday } from "../format.ts";
import { describeCopy, devFailYesterday, devToolsEnabled, fetchYesterdayCopy, memeOf, type CopyView } from "../copyApi.ts";
import { homeScenarios, roast } from "../mock.ts";
import { useMockState } from "../state.tsx";
import styles from "./Roast.module.css";

/** 돌려까기 도착: 어제 판정이 실패였을 때 다음 접속에서 보여준다. */
export function Roast() {
	const { goal, setDevResult } = useMockState();
	const [copy, setCopy] = useState<CopyView | null>(null);
	const [loading, setLoading] = useState(true);

	// 어제 돌려까기를 서버에서 받는다(사전 생성 → 없으면 생성 → 실패면 공용 문구). 실패하거나 로그인 전이면 예시 문구.
	useEffect(() => {
		let alive = true;
		// TODO: 판정 cron 이 생기면 지운다. 지금은 로컬에서만 어제를 실패로 확정해 둔다.
		const ready = devToolsEnabled ? devFailYesterday(goal) : Promise.resolve(true);
		void ready.then(fetchYesterdayCopy).then((c) => {
			if (!alive) return;
			setCopy(c);
			setLoading(false);
			setDevResult(c ? describeCopy(c) : { label: "돌려까기 요청 실패", detail: "예시 문구를 보여줘요" });
		});
		return () => {
			alive = false;
		};
	}, [goal, setDevResult]);
	const today = addDays(roast.judgeDate, 1);
	const dayIndex = daysBetween(homeScenarios.normal.startDate, roast.judgeDate) + 1;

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
				meme={copy ? memeOf(copy) : roast.meme}
				text={loading ? "돌려까기 만드는 중…" : (copy?.text ?? roast.text)}
				footer={`${goal} · ${roast.note ?? "기록 없음"}`}
			/>
			<ScreenFooter>
				<PrimaryButton to="/home">오늘은 한다</PrimaryButton>
				{/* 실제 공유는 아직 없다. 카드 미리보기로만 이동. */}
				<OutlineButton to="/card/day">이 카드 공유하기</OutlineButton>
			</ScreenFooter>
		</Screen>
	);
}
