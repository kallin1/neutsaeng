import type { ReactNode } from "react";
import { BackButton, TopBar } from "../components/TopBar.tsx";
import styles from "./CardPreview.module.css";

/** 공유 카드 화면. 카드(360×640) 둘레가 보이도록 더 어두운 바탕에 가운데 놓는다. back 이면 상단 바에 뒤로 버튼, plain 이면 바탕을 앱 배경색으로 */
export function CardPreview({ label, back = false, plain = false, children }: { label: string; back?: boolean; plain?: boolean; children: ReactNode }) {
	return (
		<>
			{back && <TopBar left={<BackButton fallback="/home" />} />}
			<main className={`${styles.page} ${back ? styles.withBar : ""} ${plain ? styles.plain : ""}`} aria-label={label}>
				{children}
			</main>
		</>
	);
}
