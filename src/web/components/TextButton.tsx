import type { ReactNode } from "react";
import { Link } from "react-router";
import styles from "./TextButton.module.css";

type Props = {
	children: ReactNode;
	/** back: "← 뒤로"(왼쪽 정렬) · plain: "그냥 둘래요" · underline: "다시 보기" */
	variant?: "back" | "plain" | "underline";
} & ({ to: string; onClick?: never } | { to?: never; onClick: () => void });

/** 보조 링크 버튼: 테두리 없는 글자 버튼. */
export function TextButton({ children, variant = "plain", to, onClick }: Props) {
	const className = `${styles.base} ${styles[variant]}`;
	if (to !== undefined) {
		return (
			<Link to={to} className={className}>
				{children}
			</Link>
		);
	}
	return (
		<button type="button" className={className} onClick={onClick}>
			{children}
		</button>
	);
}
