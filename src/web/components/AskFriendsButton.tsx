import { OutlineButton } from "./OutlineButton.tsx";
import styles from "./AskFriendsButton.module.css";

/** "내가 성공할지 물어보기" 버튼. 동작은 useAskFriends */
export function AskFriendsButton({ onClick }: { onClick: () => void }) {
	return (
		<OutlineButton onClick={onClick}>
			<span className={styles.withIcon}>
				<ShareIcon />
				내가 성공할지 물어보기
			</span>
		</OutlineButton>
	);
}

/** 공유 기호(네모에서 위로 나가는 화살표) */
function ShareIcon() {
	return (
		<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
			<path d="M12 3v12" />
			<path d="M7 8l5-5 5 5" />
			<path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
		</svg>
	);
}
