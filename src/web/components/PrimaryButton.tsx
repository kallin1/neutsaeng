import type { ReactNode } from "react";
import { Link } from "react-router";
import styles from "./PrimaryButton.module.css";

type Size = "md" | "lg" | "xl";

type Props = {
	children: ReactNode;
	/** md: 24px(공유 페이지 "이걸로 건다") · lg: 26px(기본) · xl: 32px(홈 "완료") */
	size?: Size;
} & ({ to: string; onClick?: () => void; disabled?: never } | { to?: never; onClick: () => void; disabled?: boolean });

/** 주 버튼: 라임 배경, 굵은 테두리, 딱딱한 그림자. to 가 있으면 링크, 없으면 버튼. */
export function PrimaryButton({ children, size = "lg", to, onClick, disabled }: Props) {
	const className = `${styles.button} ${styles[size]}`;
	if (to !== undefined) {
		return (
			<Link to={to} className={className} onClick={onClick}>
				{children}
			</Link>
		);
	}
	return (
		<button type="button" className={className} onClick={onClick} disabled={disabled}>
			{children}
		</button>
	);
}
