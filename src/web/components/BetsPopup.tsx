import { useEffect, useState } from "react";
import type { GoalView } from "../../shared/goal.ts";
import type { AskFriendsState } from "../askFriends.ts";
import { type BetCounts, betsOnMeTitle, fetchBetsOnMe } from "../bet.ts";
import { BetsOnMeBody, type BetsSource } from "./BetsOnMeBody.tsx";
import { Popup } from "./Popup.tsx";

type Props = {
	name: string;
	goal: GoalView;
	today: string;
	/** isBetOpen 의 답 */
	betOpen: boolean;
	/** 홈이 이미 받은 수. 다 불러온 뒤 제목이 바뀌며 깜빡이지 않게 먼저 쓴다 */
	homeCounts: BetCounts;
	/** 이 팝업의 버튼으로 물어본 결과만 넘긴다 */
	asking: AskFriendsState;
	onClose: () => void;
	/** 로그인이 풀렸을 때 */
	onUnauthorized: () => void;
};

/** 홈 카드의 친구 베팅 패널을 누르면 뜨는 나한테 건 베팅(시안). 열 때 GET /api/bets/mine 으로 받는다 */
export function BetsPopup({ name, goal, today, betOpen, homeCounts, asking, onClose, onUnauthorized }: Props) {
	const [source, setSource] = useState<BetsSource>({ kind: "loading" });
	// 닫으면 없어지는 값이라, 지난번에 열었을 때의 실패나 닫은 뒤 늦게 온 실패는 다시 열어도 안 보인다
	const [asked, setAsked] = useState(false);

	useEffect(() => {
		let alive = true;
		void fetchBetsOnMe().then((r) => {
			if (!alive) return;
			if (r.ok) return setSource({ kind: "ready", bets: r.bets });
			if (r.error === "unauthorized") return onUnauthorized();
			setSource({ kind: "error" });
		});
		return () => {
			alive = false;
		};
	}, [onUnauthorized]);

	const { ask } = asking;
	const askHere =
		ask &&
		(() => {
			setAsked(true);
			ask();
		});

	const title = betsOnMeTitle(source.kind === "ready" ? source.bets.counts : homeCounts, betOpen);

	return (
		<Popup subtitle={`${name} · ${goal.text}`} title={title} onClose={onClose}>
			<BetsOnMeBody source={source} today={today} goal={goal} betOpen={betOpen} asking={{ ...asking, ask: askHere, manualUrl: asked ? asking.manualUrl : null }} />
		</Popup>
	);
}
