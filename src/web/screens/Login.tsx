import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { SocialButton } from "../components/SocialButton.tsx";
import { BackButton, TopBar } from "../components/TopBar.tsx";
import { isPublicPath, previousPath } from "../back.ts";
import { googleLogin, leaveToLogin, loginErrorMessage, loginPath } from "../login.ts";
import { markShareLogin, pendingShare } from "../pendingShare.ts";
import styles from "./Login.module.css";

export function Login() {
	const [params] = useSearchParams();
	const [notice, setNotice] = useState(
		() => loginErrorMessage(params.get("error")) ?? (params.get("invite") === "ok" ? "베타 초대 확인! 로그인하면 바로 시작할 수 있어요." : null),
	);

	// OAuth 는 제공자 화면을 거쳐 돌아오므로 fetch 가 아니라 페이지를 이동한다.
	// 친구 링크에서 온 사람은 그 링크로 돌아가야 친구로 이어진다. 이미 목표가 있거나 구글이 다른 브라우저로 넘겨도 끊기지 않는다
	const leave = (url: string, shareId: string | undefined) => {
		if (shareId) markShareLogin(shareId);
		leaveToLogin(url);
	};
	const kakao = () => {
		const shareId = pendingShare()?.shareId;
		leave(loginPath("kakao", shareId && `/s/${shareId}`), shareId);
	};
	const google = () => {
		const shareId = pendingShare()?.shareId;
		const target = googleLogin(navigator.userAgent, window.location.origin, shareId && `/s/${shareId}`);
		if (target.kind === "navigate") leave(target.url, shareId);
		else setNotice("이 앱 안의 브라우저에서는 Google 로그인이 막혀 있어요. 메뉴에서 '다른 브라우저로 열기'를 눌러 주세요.");
	};

	return (
		<Screen label="로그인" bar={<TopBar left={<BackButton fallback="/" blocked={!isPublicPath(previousPath())} />} />}>
			<div className={styles.intro}>
				<h1 className={styles.title}>
					목표 걸기 전에
					<br />
					누군지만 알려줘
				</h1>
				<p className={styles.text}>기록을 저장하고 결과 카드를 만들려면 로그인이 필요해요.</p>
			</div>
			<ScreenFooter>
				{notice && (
					<p className={styles.notice} role="alert">
						{notice}
					</p>
				)}
				<SocialButton provider="kakao" onClick={kakao}>
					카카오 로그인
				</SocialButton>
				<SocialButton provider="google" onClick={google}>
					Google로 로그인
				</SocialButton>
				<p className={styles.terms}>
					<Link to="/privacy">개인정보처리방침</Link>
				</p>
			</ScreenFooter>
		</Screen>
	);
}
