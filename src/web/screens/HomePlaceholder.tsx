import { Screen } from "../components/Screen.tsx";
import { TextButton } from "../components/TextButton.tsx";
import { TopBar } from "../components/TopBar.tsx";
import styles from "./HomePlaceholder.module.css";

/** /home 자리표시. 홈 화면은 다음 단계에서 만든다. */
export function HomePlaceholder() {
	return (
		<Screen label="홈 준비 중">
			<TopBar />
			<div className={styles.body}>
				<p className={styles.text}>준비 중</p>
				{import.meta.env.DEV && <TextButton to="/goal/edit" variant="underline">목표 고치기 화면 보기</TextButton>}
			</div>
		</Screen>
	);
}
