import styles from "./Avatar.module.css";

/**
 * 이름 첫 글자 동그라미.
 * xs: 나한테 건 베팅 목록(크림, 2px 테두리) · sm: 홈 상단(크림) · md: 친구 카드(라임) · lg: 내 계정(라임)
 */
export function Avatar({ name, size = "sm" }: { name: string; size?: "xs" | "sm" | "md" | "lg" }) {
	return (
		<span className={`${styles.avatar} ${styles[size]}`} aria-hidden="true">
			{name.slice(0, 1)}
		</span>
	);
}
