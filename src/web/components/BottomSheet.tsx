import { useEffect, useRef, type ReactNode } from "react";
import styles from "./BottomSheet.module.css";

type Props = {
	open: boolean;
	onClose: () => void;
	/** 스크린리더용 이름(예: "로그인") */
	label: string;
	children: ReactNode;
	/** 4px 테두리(탈퇴 확인). 기본 3px(로그인 시트) */
	thick?: boolean;
};

/** 바텀 시트: 어두운 막 위에 아래쪽 크림 상자. 막을 누르거나 Esc 로 닫는다. */
export function BottomSheet({ open, onClose, label, children, thick = false }: Props) {
	const panelRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (!open) return;
		panelRef.current?.focus();
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") onClose();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [open, onClose]);

	if (!open) return null;

	return (
		<div className={styles.overlay} onClick={onClose}>
			<div
				ref={panelRef}
				role="dialog"
				aria-modal="true"
				aria-label={label}
				tabIndex={-1}
				className={`${styles.panel} ${thick ? styles.thick : ""}`}
				onClick={(e) => e.stopPropagation()}
			>
				{children}
			</div>
		</div>
	);
}

/** 시트 제목. lg: 26px(탈퇴 확인) · 기본 24px */
export function SheetTitle({ children, size = "md" }: { children: ReactNode; size?: "md" | "lg" }) {
	return <div className={`${styles.title} ${size === "lg" ? styles.titleLg : ""}`}>{children}</div>;
}

/** 시트 설명 문단. ink: 진한 글자(탈퇴 확인) · 기본 흐린 글자 */
export function SheetText({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "ink" }) {
	return <p className={`${styles.text} ${tone === "ink" ? styles.textInk : ""}`}>{children}</p>;
}
