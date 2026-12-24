import { useState } from "react";
import { shareLink, shareUrl } from "./shareApi.ts";

type Result = { kind: "copied" } | { kind: "failed"; url: string } | null;

/**
 * "내가 성공할지 물어보기": 휴대폰은 공유 시트, PC 는 복사. 둘 다 안 되면 주소를 보여줘 직접 복사하게 한다.
 * 목표가 없어 링크가 없으면 ask 는 null(버튼을 두지 않는다).
 */
export function useAskFriends(goalText: string, shareId: string | null) {
	const [result, setResult] = useState<Result>(null);

	// 링크는 화면 데이터로 미리 받아 두고 누른 그 자리에서 공유 시트를 연다(iOS 는 누른 뒤 기다리면 막는다)
	async function ask(id: string) {
		setResult(null);
		const url = shareUrl(window.location.origin, id);
		const outcome = await shareLink({ text: `내 목표: ${goalText}. 끝까지 해낼지 걸어 봐!`, url });
		if (outcome === "copied") setResult({ kind: "copied" });
		if (outcome === "failed") setResult({ kind: "failed", url });
	}

	const manualUrl = result?.kind === "failed" ? result.url : null;
	const notice = result?.kind === "copied" ? "링크를 복사했어요. 친구에게 붙여 넣어 보내 주세요." : manualUrl && `이 주소를 복사해 보내 주세요: ${manualUrl}`;
	return { notice, manualUrl, ask: shareId === null ? null : () => void ask(shareId) };
}
