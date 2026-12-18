import type { ReactNode } from "react";
import styles from "./SocialButton.module.css";

type Props = {
	provider: "kakao" | "google";
	children: ReactNode;
	onClick: () => void;
};

/**
 * 카카오·Google 로그인 버튼(모양만. 누르면 할 일은 onClick 이 정한다).
 * 두 회사 디자인 가이드 때문에 앱의 굵은 테두리·그림자 스타일을 쓰지 않는다.
 * 카카오: 심볼 없이 쓸 수 없고 레이블은 "카카오 로그인" 또는 "로그인"만.
 * Google: 공식 컬러 "G" 그대로, 다른 로그인 버튼보다 작거나 덜 눈에 띄면 안 된다.
 */
export function SocialButton({ provider, children, onClick }: Props) {
	return (
		<button type="button" className={`${styles.button} ${styles[provider]}`} onClick={onClick}>
			{provider === "kakao" ? <KakaoSymbol /> : <GoogleLogo />}
			<span className={styles.label}>{children}</span>
		</button>
	);
}

function KakaoSymbol() {
	return (
		<svg className={styles.symbol} width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
			<path
				fillRule="evenodd"
				clipRule="evenodd"
				d="M9 .6C4.03.6 0 3.713 0 7.554c0 2.389 1.558 4.495 3.932 5.748l-.999 3.648c-.088.322.28.579.564.392l4.377-2.889c.369.036.745.057 1.126.057 4.971 0 9-3.113 9-6.956C18 3.713 13.971.6 9 .6"
				fill="#000000"
			/>
		</svg>
	);
}

function GoogleLogo() {
	return (
		<svg className={styles.symbol} width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
			<path
				fill="#EA4335"
				d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
			/>
			<path
				fill="#4285F4"
				d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
			/>
			<path
				fill="#FBBC05"
				d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
			/>
			<path
				fill="#34A853"
				d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
			/>
		</svg>
	);
}
