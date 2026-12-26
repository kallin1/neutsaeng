import type { ReactNode } from "react";
import { BottomSheet, SheetText, SheetTitle } from "./BottomSheet.tsx";
import styles from "./ConfirmSheet.module.css";
import { OutlineButton } from "./OutlineButton.tsx";

type Props = {
	open: boolean;
	title: string;
	children: ReactNode;
	cancelLabel: string;
	confirmLabel: string;
	/** success: 성공 색 · fail: 실패 색 */
	tone: "success" | "fail";
	onCancel: () => void;
	onConfirm: () => void;
};

/** 되돌릴 수 없는 일을 하기 전에 한 번 더 묻는 시트. 바로 확인이 눌리지 않게 포커스는 시트가 받는다(BottomSheet) */
export function ConfirmSheet({ open, title, children, cancelLabel, confirmLabel, tone, onCancel, onConfirm }: Props) {
	return (
		<BottomSheet open={open} onClose={onCancel} label={title}>
			<SheetTitle>{title}</SheetTitle>
			<SheetText tone="ink">{children}</SheetText>
			<div className={styles.buttons}>
				<OutlineButton onClick={onCancel}>{cancelLabel}</OutlineButton>
				<button type="button" className={`${styles.confirm} ${styles[tone]}`} onClick={onConfirm}>
					{confirmLabel}
				</button>
			</div>
		</BottomSheet>
	);
}
