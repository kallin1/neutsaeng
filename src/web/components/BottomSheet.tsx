import { useEffect, useRef, type ReactNode } from "react";
import styles from "./BottomSheet.module.css";

type Props = {
	open: boolean;
	onClose: () => void;
	/** 스크린리더용 이름(예: "로그인") */
	label: string;
	/** center: 입력이 있는 모달. 화면 가운데에 두고 휴대폰 키보드가 올라오면 남은 자리의 가운데로 옮긴다 */
	placement?: "bottom" | "center";
	children: ReactNode;
};

/** 바텀 시트: 어두운 막 위에 아래쪽 크림 상자. 막을 누르거나 Esc 로 닫는다. */
export function BottomSheet({ open, onClose, label, placement = "bottom", children }: Props) {
	const overlayRef = useRef<HTMLDivElement>(null);
	const panelRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (open) panelRef.current?.focus();
	}, [open]);

	useEffect(() => {
		if (!open) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") onClose();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [open, onClose]);

	// 키보드가 올라와도 fixed 와 dvh 는 그대로라, 가려진 만큼 막의 안쪽 여백으로 뺀다
	useEffect(() => {
		const viewport = window.visualViewport;
		if (!open || placement !== "center" || !viewport) return;
		const fit = () => {
			const overlay = overlayRef.current;
			if (!overlay) return;
			const hiddenBelow = overlay.clientHeight - viewport.offsetTop - viewport.height;
			overlay.style.setProperty("--hidden-above", `${Math.max(0, viewport.offsetTop)}px`);
			overlay.style.setProperty("--hidden-below", `${Math.max(0, hiddenBelow)}px`);
		};
		fit();
		viewport.addEventListener("resize", fit);
		viewport.addEventListener("scroll", fit);
		return () => {
			viewport.removeEventListener("resize", fit);
			viewport.removeEventListener("scroll", fit);
		};
	}, [open, placement]);

	if (!open) return null;

	return (
		<div ref={overlayRef} className={`${styles.overlay} ${placement === "center" ? styles.center : ""}`} onClick={onClose}>
			<div
				ref={panelRef}
				role="dialog"
				aria-modal="true"
				aria-label={label}
				tabIndex={-1}
				className={styles.panel}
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
