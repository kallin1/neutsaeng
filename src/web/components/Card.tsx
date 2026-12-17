import type { CSSProperties, ReactNode } from "react";
import styles from "./Card.module.css";

type Props = {
	children: ReactNode;
	/** cream: 기본 카드 · orangeSoft: 경고 상자(목표 고치기) */
	tone?: "cream" | "orangeSoft";
	/** md: 14px · lg: 16px */
	radius?: "md" | "lg";
	/** 그림자: md 5px(기본) · sm 4px(친구 카드) · false 없음 */
	shadow?: false | "sm" | "md";
	/** 안쪽 여백(시안마다 다르다). 기본 16px 18px */
	padding?: string;
	gap?: number;
	as?: "div" | "section";
	label?: string;
};

/** 카드 박스: 크림 배경, 3px 테두리, 딱딱한 그림자. */
export function Card({
	children,
	tone = "cream",
	radius = "md",
	shadow = "md",
	padding = "16px 18px",
	gap = 4,
	as: Tag = "div",
	label,
}: Props) {
	const className = [styles.card, styles[tone], styles[radius], shadow === "md" ? styles.shadow : shadow === "sm" ? styles.shadowSm : ""].join(" ");
	const style = { padding, gap } satisfies CSSProperties;
	return (
		<Tag className={className} style={style} aria-label={label}>
			{children}
		</Tag>
	);
}

/** 카드 안의 작은 라벨(예: "내 목표") */
export function CardLabel({ children }: { children: ReactNode }) {
	return <div className={styles.label}>{children}</div>;
}
