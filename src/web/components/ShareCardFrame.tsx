import type { ReactNode, Ref } from "react";
import { Logo } from "./Logo.tsx";
import styles from "./ShareCardFrame.module.css";

type Props = {
	label: string;
	children: ReactNode;
	/** 높이를 9:16 대신 내용에 맞춘다 */
	fit?: boolean;
	ref?: Ref<HTMLDivElement>;
};

/** 공유 카드 틀(360×640, 9:16). 왼쪽 위 로고, 오른쪽 위 "12/24 | DAY 3, 2일 성공". */
export function ShareCardFrame({ label, children, fit = false, ref }: Props) {
	return (
		<div ref={ref} className={`${styles.frame} ${fit ? styles.fit : ""}`}>
			<div className={styles.head}>
				<Logo className={styles.logo} />
				<div className={styles.label}>{label}</div>
			</div>
			{children}
		</div>
	);
}
