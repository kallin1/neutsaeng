import { Screen } from "../components/Screen.tsx";
import { TextButton } from "../components/TextButton.tsx";
import { TopBar } from "../components/TopBar.tsx";
import styles from "./Placeholder.module.css";

/** 아직 만들지 않은 화면 자리표시 */
export function Placeholder({ title }: { title: string }) {
	return (
		<Screen label={`${title} 준비 중`}>
			<TextButton to="/home" variant="back">
				← 홈
			</TextButton>
			<TopBar />
			<div className={styles.body}>
				<p className={styles.title}>{title}</p>
				<p className={styles.text}>준비 중</p>
			</div>
		</Screen>
	);
}
