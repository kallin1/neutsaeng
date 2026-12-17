import type { ReactNode } from "react";
import styles from "./Badge.module.css";

type Props = {
	children: ReactNode;
	tone: "pink" | "orange";
	/** sm: 2px 테두리("어젯밤 2시, 판정 나옴") · md: 3px(카드 안 "칭찬"/"돌려까기") · lg: Day 카드 큰 배지 */
	size?: "sm" | "md" | "lg";
};

/** 둥근 배지 */
export function Badge({ children, tone, size = "md" }: Props) {
	return <div className={`${styles.badge} ${styles[tone]} ${styles[size]}`}>{children}</div>;
}
