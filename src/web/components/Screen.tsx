import type { ReactNode } from "react";
import styles from "./Screen.module.css";

/**
 * 화면 한 장. 시안의 바깥 틀(남색 배경, 28px 22px 여백, 세로 18px 간격)과 같다.
 * share: 공유 페이지(24px 22px 여백, 22px 간격). bar: 상단 바(TopBar), 없는 화면은 비운다
 */
export function Screen({ children, label, variant, bar }: { children: ReactNode; label?: string; variant?: "share"; bar?: ReactNode }) {
	return (
		<>
			{bar}
			<main className={`${styles.screen} ${variant === "share" ? styles.share : ""} ${bar ? styles.withBar : ""}`} aria-label={label}>
				{children}
			</main>
		</>
	);
}

/** 화면 맨 아래로 밀어 붙이는 묶음(시안의 margin-top: auto 영역). */
export function ScreenFooter({ children, gap = "md" }: { children: ReactNode; gap?: "sm" | "md" }) {
	return <div className={`${styles.footer} ${gap === "sm" ? styles.gapSm : ""}`}>{children}</div>;
}
