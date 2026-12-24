import type { ReactNode } from "react";
import { Logo } from "./Logo.tsx";
import styles from "./TopBar.module.css";

/** 상단 로고 바: 왼쪽 "늦생" 로고, 오른쪽은 화면마다 다른 내용. */
export function TopBar({ right, size = "md" }: { right?: ReactNode; size?: "md" | "sm" }) {
	return (
		<header className={styles.bar}>
			<Logo className={`${styles.logo} ${size === "sm" ? styles.sm : ""}`} />
			{right}
		</header>
	);
}

/** 로고 바 오른쪽의 작은 글자(예: "~ 12/31", "12/24 (목)") */
export function TopBarText({ children }: { children: ReactNode }) {
	return <div className={styles.text}>{children}</div>;
}
