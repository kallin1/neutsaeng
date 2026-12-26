import type { ReactNode } from "react";
import { BackButton, TopBar } from "../components/TopBar.tsx";
import styles from "./CardPreview.module.css";

/** 공유 카드 화면. 카드를 앱 배경 가운데에 놓는다. back 이면 상단 바에 뒤로 버튼 */
export function CardPreview({ label, back = false, children }: { label: string; back?: boolean; children: ReactNode }) {
	return (
		<>
			{back && <TopBar left={<BackButton fallback="/home" />} />}
			<main className={`${styles.page} ${back ? styles.withBar : ""}`} aria-label={label}>
				{children}
			</main>
		</>
	);
}
