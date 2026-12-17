import type { ReactNode } from "react";
import styles from "./TextField.module.css";

type Props = {
	id: string;
	label: ReactNode;
	value: string;
	onChange: (value: string) => void;
	maxLength: number;
	placeholder?: string;
	/** lime: 라임 테두리(주 입력) · muted: 흐린 테두리 */
	accent?: "lime" | "muted";
	/** lg: 18px 굵게(목표) · md: 16px */
	size?: "lg" | "md";
	/** 입력창 아래 작은 안내 */
	children?: ReactNode;
	/** 라벨·입력창·안내 사이 간격(px). 기본 8 */
	gap?: number;
};

/** 라벨 + 어두운 입력창. 시안의 목표·이름·한 줄 기록 입력. */
export function TextField({
	id,
	label,
	value,
	onChange,
	maxLength,
	placeholder,
	accent = "lime",
	size = "md",
	children,
	gap = 8,
}: Props) {
	return (
		<div className={styles.field} style={{ gap }}>
			<label htmlFor={id} className={styles.label}>
				{label}
			</label>
			<input
				id={id}
				type="text"
				className={`${styles.input} ${styles[accent]} ${styles[size]}`}
				value={value}
				maxLength={maxLength}
				placeholder={placeholder}
				onChange={(e) => onChange(e.target.value)}
			/>
			{children}
		</div>
	);
}

/** 입력창 아래 흐린 안내 글자 */
export function FieldHint({ children }: { children: ReactNode }) {
	return <div className={styles.hint}>{children}</div>;
}
