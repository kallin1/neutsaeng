import { useState } from "react";
import { joinedDaysOf } from "../shared/goal.ts";
import { shareLink, shareUrl } from "./shareApi.ts";

type Result = { kind: "copied" } | { kind: "failed"; url: string } | null;

interface AskGoal {
	text: string;
	startDate: string;
	endDate: string;
}

export interface AskFriendsState {
	/** 목표가 없어 공유 링크가 없으면 null(버튼을 두지 않는다) */
	ask: (() => void) | null;
	/** 공유도 복사도 못 했을 때 직접 복사할 주소 */
	manualUrl: string | null;
	/** 복사했을 때의 안내 */
	notice: string | null;
}

/** 링크와 함께 보내는 말 */
export function askText(goal: AskGoal): string {
	return `내 목표: ${goal.text}. ${joinedDaysOf(goal)}일 동안 얼마나 해낼지 걸어 봐!`;
}

/**
 * "내 목표 공유하고 예측 받기": 휴대폰은 공유 시트, PC 는 복사. 둘 다 안 되면 주소를 보여줘 직접 복사하게 한다.
 */
export function useAskFriends(goal: AskGoal | null, shareId: string | null): AskFriendsState {
	const [result, setResult] = useState<Result>(null);

	// 링크는 화면 데이터로 미리 받아 두고 누른 그 자리에서 공유 시트를 연다(iOS 는 누른 뒤 기다리면 막는다)
	async function ask(goal: AskGoal, id: string) {
		setResult(null);
		const url = shareUrl(window.location.origin, id);
		const outcome = await shareLink({ text: askText(goal), url });
		if (outcome === "copied") setResult({ kind: "copied" });
		if (outcome === "failed") setResult({ kind: "failed", url });
	}

	return {
		ask: goal === null || shareId === null ? null : () => void ask(goal, shareId),
		manualUrl: result?.kind === "failed" ? result.url : null,
		notice: result?.kind === "copied" ? "링크를 복사했어요. 친구에게 붙여 넣어 보내 주세요." : null,
	};
}
