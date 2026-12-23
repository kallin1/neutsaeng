import type { ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { TextButton } from "../components/TextButton.tsx";
import styles from "./CardPreview.module.css";

/** 공유 카드 화면. 카드(360×640) 둘레가 보이도록 더 어두운 바탕에 가운데 놓는다. back 이면 위에 뒤로 버튼 */
export function CardPreview({ label, back = false, children }: { label: string; back?: boolean; children: ReactNode }) {
	return (
		<main className={styles.page} aria-label={label}>
			{back && <BackButton />}
			{children}
		</main>
	);
}

function BackButton() {
	const navigate = useNavigate();
	const location = useLocation();
	// 앱 안에서 넘어왔으면 그 화면으로, 링크로 바로 열었으면 홈으로
	const back = () => (location.key === "default" ? navigate("/home") : navigate(-1));
	return (
		<div className={styles.top}>
			<TextButton onClick={() => void back()} variant="back">
				← 뒤로
			</TextButton>
		</div>
	);
}
