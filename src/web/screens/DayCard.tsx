import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { preloadCapture } from "../cardImage.ts";
import { fetchCards } from "../cards.ts";
import { CopyCard } from "../components/CopyCard.tsx";
import { ShareCardFrame } from "../components/ShareCardFrame.tsx";
import { ShareImageActions } from "../components/ShareImageActions.tsx";
import { dayShareCardOf, type DayShareCard } from "../dayCard.ts";
import { monthDay } from "../format.ts";
import { fetchHome } from "../home.ts";
import { rememberReturnPath } from "../returnPath.ts";
import { needsExternalBrowser } from "../shareApi.ts";
import { CardPreview } from "./CardPreview.tsx";
import styles from "./DayCard.module.css";

type Source = { kind: "loading" } | { kind: "ready"; card: DayShareCard } | { kind: "missing" } | { kind: "error" };

const LABEL = "Day 카드";

/** Day 공유 카드(9:16): ?date= 판정일의 칭찬이나 실패 카드. 라우터의 로그인 확인 밖이라 직접 세션을 확인한다. */
export function DayCard() {
	const navigate = useNavigate();
	const date = useSearchParams()[0].get("date") ?? "";
	const [source, setSource] = useState<Source>({ kind: "loading" });
	const frameRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		let alive = true;
		if (!needsExternalBrowser()) preloadCapture();
		void Promise.all([fetchHome(), fetchCards()]).then(([home, cards]) => {
			if (!alive) return;
			if ((!home.ok && home.error === "unauthorized") || (!cards.ok && cards.error === "unauthorized")) {
				rememberReturnPath(`/card/day?date=${date}`);
				return navigate("/login");
			}
			if (!home.ok || !cards.ok) return setSource({ kind: "error" });
			const card = dayShareCardOf(date, home.home, cards.view);
			setSource(card ? { kind: "ready", card } : { kind: "missing" });
		});
		return () => {
			alive = false;
		};
	}, [navigate, date]);

	if (source.kind === "loading") return <CardPreview label={LABEL} back>{null}</CardPreview>;
	if (source.kind !== "ready") {
		return (
			<CardPreview label={LABEL} back>
				<p className={styles.message} role="alert">
					{source.kind === "missing" ? "이 날 받은 카드가 없어요." : "카드를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요."}
				</p>
			</CardPreview>
		);
	}

	const { card } = source;
	const label = `${monthDay(card.judgeDate)} | DAY ${card.dayNumber}, ${card.successDays}일 성공`;
	const result = card.kind === "praise" ? "성공" : "실패";

	return (
		<CardPreview label={LABEL} back>
			<ShareCardFrame ref={frameRef} label={label} fit>
				<CopyCard
					kind={card.kind}
					judgeDate={card.judgeDate}
					goal={card.goal}
					text={card.text}
					note={card.note}
					meme={card.meme}
				/>
			</ShareCardFrame>
			<ShareImageActions
				target={frameRef}
				fileName={`neutsaeng-day-${card.judgeDate}.png`}
				alt={`늦생 ${label}, 이날은 ${result}: ${card.meme ? `${card.meme.top} / ${card.meme.bottom}. ` : ""}${card.text}`}
			/>
		</CardPreview>
	);
}
