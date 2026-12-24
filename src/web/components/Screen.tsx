import type { ReactNode } from "react";
import styles from "./Screen.module.css";

/**
 * 화면 한 장. 시안의 바깥 틀(28px 22px 여백, 세로 18px 간격)과 같다.
 * share: 공유 페이지(24px 22px 여백, 22px 간격) · phase: 홈 양초 단계(색이 바뀐다, tokens.css)
 */
export function Screen({ children, label, variant, phase }: { children: ReactNode; label?: string; variant?: "share"; phase?: string }) {
	return (
		<main className={`${styles.screen} ${variant === "share" ? styles.share : ""}`} aria-label={label} data-phase={phase}>
			{children}
		</main>
	);
}

/** 화면 맨 아래로 밀어 붙이는 묶음(시안의 margin-top: auto 영역). */
export function ScreenFooter({ children, gap = "md" }: { children: ReactNode; gap?: "sm" | "md" }) {
	return <div className={`${styles.footer} ${gap === "sm" ? styles.gapSm : ""}`}>{children}</div>;
}
