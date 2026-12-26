import { OutlineButton } from "./OutlineButton.tsx";

/** "내가 얼마나 해낼지 물어보기" 버튼. 동작은 useAskFriends */
export function AskFriendsButton({ onClick }: { onClick: () => void }) {
	return (
		<OutlineButton onClick={onClick}>
			<span aria-hidden="true">↗</span>
			<span>내가 얼마나 해낼지 물어보기</span>
		</OutlineButton>
	);
}
