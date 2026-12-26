import type { ReactNode } from "react";
import { BottomSheet, SheetText, SheetTitle } from "./BottomSheet.tsx";
import styles from "./ConfirmSheet.module.css";
import { OutlineButton } from "./OutlineButton.tsx";

type Props = {
	open: boolean;
	title: string;
	children: ReactNode;
	/** 확인하면서 같이 적는 입력. 있으면 휴대폰 키보드에 가리지 않게 화면 가운데에 띄운다 */
	input?: ReactNode;
	cancelLabel: string;
	confirmLabel: string;
	/** success: 성공 색 · fail: 실패 색 */
	tone: "success" | "fail";
	onCancel: () => void;
	onConfirm: () => void;
};

/** 되돌릴 수 없는 일을 하기 전에 한 번 더 묻는 시트. 바로 확인이 눌리지 않게 포커스는 시트가 받는다(BottomSheet) */
export function ConfirmSheet({ open, title, children, input, cancelLabel, confirmLabel, tone, onCancel, onConfirm }: Props) {
	return (
		<BottomSheet open={open} onClose={onCancel} label={title} placement={input ? "center" : "bottom"}>
			<SheetTitle>{title}</SheetTitle>
			<SheetText tone="ink">{children}</SheetText>
			{input}
			<div className={styles.buttons}>
				<OutlineButton onClick={onCancel}>{cancelLabel}</OutlineButton>
				<button type="button" className={`${styles.confirm} ${styles[tone]}`} onClick={onConfirm}>
					{confirmLabel}
				</button>
			</div>
		</BottomSheet>
	);
}
