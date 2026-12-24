import type { ReactNode } from "react";
import { Link } from "react-router";
import styles from "./OutlineButton.module.css";

type Props = { children: ReactNode } & ({ to: string; onClick?: never } | { to?: never; onClick: () => void });

/** 보조 버튼: 흰 바탕, 굵은 검정 테두리, 아래 그림자. to 가 있으면 링크, 없으면 버튼. */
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
