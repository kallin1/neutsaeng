import { daysBetween } from "../../shared/day.ts";
import { CopyCard } from "../components/CopyCard.tsx";
import { ShareCardFrame } from "../components/ShareCardFrame.tsx";
import { monthDay } from "../format.ts";
import { homeScenarios, memeCards } from "../mock.ts";
import { CardPreview } from "./CardPreview.tsx";

/** 짤 붙은 카드 두 장(칭찬·돌려까기). Day 카드와 같은 틀에 문구 위로 짤 칸이 생긴다. */
export function MemeCards() {
	const { startDate } = homeScenarios.normal;
	return (
		<CardPreview label="짤 붙은 카드 미리보기">
			{memeCards.map((c) => (
				<ShareCardFrame key={c.judgeDate} label={`DAY ${daysBetween(startDate, c.judgeDate) + 1} · ${monthDay(c.judgeDate)}`}>
					<CopyCard kind={c.kind} meme={c.meme} text={c.text} fill footer={`오늘 한 줄: ${c.note ?? "기록 없음"}`} />
				</ShareCardFrame>
			))}
		</CardPreview>
	);
}
