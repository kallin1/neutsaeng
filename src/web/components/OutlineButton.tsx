import type { ReactNode } from "react";
import { Link } from "react-router";
import styles from "./OutlineButton.module.css";

type Props = { children: ReactNode } & ({ to: string; onClick?: never; disabled?: never } | { to?: never; onClick: () => void; disabled?: boolean });

/** 보조 버튼: 흰 바탕, 얇은 테두리. to 가 있으면 링크, 없으면 버튼. */
export function OutlineButton({ children, to, onClick, disabled }: Props) {
	if (to !== undefined) {
		return (
			<Link to={to} className={styles.button}>
				{children}
			</Link>
		);
	}
	return (
		<button type="button" className={styles.button} onClick={onClick} disabled={disabled}>
			{children}
		</button>
	);
}
