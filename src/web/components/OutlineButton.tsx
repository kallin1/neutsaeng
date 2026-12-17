import type { ReactNode } from "react";
import { Link } from "react-router";
import styles from "./OutlineButton.module.css";

type Props = { children: ReactNode } & ({ to: string; onClick?: never } | { to?: never; onClick: () => void });

/** 보조 외곽선 버튼("이 카드 공유하기", "로그아웃") */
export function OutlineButton({ children, to, onClick }: Props) {
	if (to !== undefined) {
		return (
			<Link to={to} className={styles.button}>
				{children}
			</Link>
		);
	}
	return (
		<button type="button" className={styles.button} onClick={onClick}>
			{children}
		</button>
	);
}
