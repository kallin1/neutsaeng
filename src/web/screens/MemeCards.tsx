import { daysBetween } from "../../shared/day.ts";
import { CopyCard } from "../components/CopyCard.tsx";
import { ShareCardFrame } from "../components/ShareCardFrame.tsx";
import { monthDay } from "../format.ts";
import { cardGoal, memeCards } from "../mock.ts";
import { CardPreview } from "./CardPreview.tsx";

/** 짤 붙은 카드(이미지 자리 두 장, 문자 화면 두 장). Day 카드와 같은 틀에 문구 위로 짤 칸이 생긴다. */
export function MemeCards() {
	const { text, startDate } = cardGoal;
	return (
		<CardPreview label="짤 붙은 카드 미리보기">
			{memeCards.map((c) => (
				<ShareCardFrame key={c.judgeDate} label={`${monthDay(c.judgeDate)} | DAY ${daysBetween(startDate, c.judgeDate) + 1}`} fit>
					<CopyCard kind={c.kind} judgeDate={c.judgeDate} goal={text} meme={c.meme} text={c.text} note={c.note} />
				</ShareCardFrame>
			))}
		</CardPreview>
	);
}
