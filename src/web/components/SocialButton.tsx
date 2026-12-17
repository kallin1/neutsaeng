import type { ReactNode } from "react";
import styles from "./SocialButton.module.css";

type Props = {
	provider: "kakao" | "google";
	children: ReactNode;
	onClick: () => void;
	/** 로그인 화면은 아이콘을 붙이고, 바텀 시트는 글자만 쓴다 */
	withIcon?: boolean;
};

/** 카카오·Google 로그인 버튼(모양만. 실제 로그인은 하지 않는다). */
export function SocialButton({ provider, children, onClick, withIcon = false }: Props) {
	return (
		<button
			type="button"
			className={`${styles.button} ${styles[provider]} ${withIcon ? styles.withIcon : ""}`}
			onClick={onClick}
		>
			{withIcon && (provider === "kakao" ? <KakaoIcon /> : <GoogleIcon />)}
			{children}
		</button>
	);
}

function KakaoIcon() {
	return (
		<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
			<path
				d="M10 3C5.6 3 2 5.8 2 9.2c0 2.2 1.5 4.1 3.7 5.2l-.9 3.2 3.6-2.4c.5.1 1 .1 1.6.1 4.4 0 8-2.8 8-6.1S14.4 3 10 3z"
				fill="currentColor"
			/>
		</svg>
	);
}

function GoogleIcon() {
	return (
		<span className={styles.googleIcon} aria-hidden="true">
			G
		</span>
	);
}
