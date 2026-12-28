import type { AskFriendsState } from "../askFriends.ts";
import { ManualCopy } from "./ManualCopy.tsx";
import { OutlineButton } from "./OutlineButton.tsx";
import { ShareIcon } from "./ShareIcon.tsx";
import styles from "./AskFriends.module.css";

/** "내 목표 공유하고 예측 받기" 버튼과 누른 결과. 사이 간격은 감싸는 쪽이 정한다 */
export function AskFriends({ ask, manualUrl, notice }: AskFriendsState) {
	if (!ask) return null;
	return (
		<>
			<OutlineButton onClick={ask}>
				<ShareIcon />
				<span>내 목표 공유하고 예측 받기</span>
			</OutlineButton>
			{manualUrl && <ManualCopy url={manualUrl} />}
			{notice && (
				<p className={styles.notice} role="status">
					{notice}
				</p>
			)}
		</>
	);
}
