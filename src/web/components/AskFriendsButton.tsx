import styles from "./AskFriendsButton.module.css";

/** "내가 성공할지 물어보기" 버튼. 동작은 useAskFriends */
export function AskFriendsButton({ onClick }: { onClick: () => void }) {
	return (
		<button type="button" className={styles.button} onClick={onClick}>
			<span aria-hidden="true">↗</span>
			<span>내가 성공할지 물어보기</span>
		</button>
	);
}
