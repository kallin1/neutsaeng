import styles from "./RatioBar.module.css";

type Props = {
	success: number;
	fail: number;
	/** md: 공유 페이지(시안 14px) · lg: 나한테 건 베팅(시안 18px) */
	size?: "md" | "lg";
};

/** 성공(분홍)·실패(주황) 비율 막대 */
export function RatioBar({ success, fail, size = "md" }: Props) {
	const total = success + fail;
	const pct = total === 0 ? 50 : (success / total) * 100;
	return (
		<div className={`${styles.bar} ${styles[size]}`} role="img" aria-label={`성공 ${success}명, 실패 ${fail}명`}>
			<div className={styles.success} style={{ width: `${pct}%` }} />
			<div className={styles.fail} />
		</div>
	);
}
