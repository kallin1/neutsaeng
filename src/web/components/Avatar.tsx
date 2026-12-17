import styles from "./Avatar.module.css";

/** 이름 첫 글자 동그라미. sm: 홈 상단(40px, 크림) · lg: 내 계정(56px, 라임) */
export function Avatar({ name, size = "sm" }: { name: string; size?: "sm" | "lg" }) {
	return (
		<span className={`${styles.avatar} ${styles[size]}`} aria-hidden="true">
			{name.slice(0, 1)}
		</span>
	);
}
