import type { ReactNode } from "react";
import styles from "./CardPreview.module.css";

/** 공유 카드 미리보기 화면. 카드(360×640) 둘레가 보이도록 더 어두운 바탕에 가운데 놓는다. */
export function CardPreview({ label, children }: { label: string; children: ReactNode }) {
	return (
		<main className={styles.page} aria-label={label}>
			{children}
		</main>
	);
}
