import type { GoalView } from "../../shared/goal.ts";
import { betDeadlineText } from "../bet.ts";
import styles from "./FirstSharePopup.module.css";
import { Popup } from "./Popup.tsx";
import { PrimaryButton } from "./PrimaryButton.tsx";
import { ShareIcon } from "./ShareIcon.tsx";
import { TextButton } from "./TextButton.tsx";

type Props = {
	goal: GoalView;
	betDeadlineDate: string;
	onShare: () => void;
	onClose: () => void;
};

/** 첫 목표를 등록하고 처음 들어온 홈에서 한 번 뜨는 안내. 거는 사람은 친구라 "걸어 보라고 해요"로 말한다 */
export function FirstSharePopup({ goal, betDeadlineDate, onShare, onClose }: Props) {
	return (
		<Popup
			subtitle={`내 목표 · ${goal.text}`}
			title={
				<>
					친구에게 목표를 공유하고
					<br />
					베팅해 보라고 하세요 <span aria-hidden="true">🎲</span>
				</>
			}
			onClose={onClose}
		>
			<p className={styles.text}>
				내가 얼마나 해낼지 친구들이 걸어요.
				<br />
				<strong>{betDeadlineText(betDeadlineDate)}</strong>까지 걸 수 있어요.
			</p>
			<div className={styles.buttons}>
				<PrimaryButton size="md" onClick={onShare}>
					<span className={styles.share}>
						<ShareIcon />
						<span>친구에게 공유하기</span>
					</span>
				</PrimaryButton>
				<TextButton onClick={onClose}>나중에 할게요</TextButton>
			</div>
		</Popup>
	);
}
