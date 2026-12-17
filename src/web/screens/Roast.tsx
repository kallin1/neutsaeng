import { addDays, daysBetween } from "../../shared/day.ts";
import { Badge } from "../components/Badge.tsx";
import { CopyCard } from "../components/CopyCard.tsx";
import { OutlineButton } from "../components/OutlineButton.tsx";
import { PrimaryButton } from "../components/PrimaryButton.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { TopBar, TopBarText } from "../components/TopBar.tsx";
import { monthDayWeekday } from "../format.ts";
import { homeScenarios, roast } from "../mock.ts";
import { useMockState } from "../state.tsx";
import styles from "./Roast.module.css";

/** 돌려까기 도착: 어제 판정이 실패였을 때 다음 접속에서 보여준다. */
export function Roast() {
	const { goal } = useMockState();
	const today = addDays(roast.judgeDate, 1);
	const dayIndex = daysBetween(homeScenarios.normal.startDate, roast.judgeDate) + 1;

	return (
		<Screen label="돌려까기 도착">
			<TopBar right={<TopBarText>{monthDayWeekday(today)}</TopBarText>} />
			<div className={styles.head}>
				<Badge tone="orange" size="sm">
					어젯밤 2시, 판정 나옴
				</Badge>
				<div className={styles.title}>DAY {dayIndex}는 실패예요</div>
			</div>
			<CopyCard
				kind="roast"
				meme={roast.meme}
				text={roast.text}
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
