import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import styles from "./Popup.module.css";

type Props = {
	/** 제목 위 작은 글자. 없으면 그 줄에 제목을 둔다 */
	subtitle?: ReactNode;
	title: ReactNode;
	onClose: () => void;
	children: ReactNode;
};

/** 화면 가운데 모달: 홈 카드와 같은 얇은 테두리와 옅은 그림자. ✕, 막, Esc 로 닫는다. 열 때만 그린다 */
export function Popup({ subtitle, title, onClose, children }: Props) {
	const closeRef = useRef<HTMLButtonElement>(null);
	const titleId = useId();

	useEffect(() => {
		closeRef.current?.focus({ preventScroll: true });
	}, []);

	useEffect(() => {
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);

	const heading = (
		<h2 id={titleId} className={styles.title}>
			{title}
		</h2>
	);

	return createPortal(
		<div className={styles.backdrop} onClick={(e) => e.target === e.currentTarget && onClose()}>
			<div className={styles.card} role="dialog" aria-modal="true" aria-labelledby={titleId}>
				<div className={styles.topRow}>
					{subtitle ? <p className={styles.subtitle}>{subtitle}</p> : heading}
					<button ref={closeRef} type="button" className={styles.closeIcon} onClick={onClose} aria-label="닫기">
						<span className={styles.closeDot} aria-hidden="true">
							✕
						</span>
					</button>
				</div>
				{subtitle && heading}
				{children}
			</div>
		</div>,
		document.body,
	);
}
