import type { ReactNode } from "react";
import styles from "./ShareCardFrame.module.css";

/** 공유 카드 틀(360×640, 9:16). 왼쪽 위 로고, 오른쪽 위 "DAY 3 · 12/24". */
export function ShareCardFrame({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className={styles.frame}>
			<div className={styles.head}>
				<div className={styles.logo}>늦생</div>
				<div className={styles.label}>{label}</div>
			</div>
			{children}
		</div>
	);
}
