import { useNavigate } from "react-router";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { SocialButton } from "../components/SocialButton.tsx";
import { TextButton } from "../components/TextButton.tsx";
import styles from "./Login.module.css";

export function Login() {
	const navigate = useNavigate();
	// 실제 로그인은 아직 없다. 어느 버튼이든 목표 등록으로 넘어간다.
	const start = () => navigate("/goal");

	return (
		<Screen label="로그인">
			<TextButton to="/" variant="back">
				← 뒤로
			</TextButton>
			<div className={styles.intro}>
				<h1 className={styles.title}>
					목표 걸기 전에
					<br />
					누군지만 알려줘
				</h1>
				<p className={styles.text}>기록을 저장하고 결과 카드를 만들려면 로그인이 필요해요.</p>
			</div>
			<ScreenFooter>
				<SocialButton provider="kakao" withIcon onClick={start}>
					카카오로 시작하기
				</SocialButton>
				<SocialButton provider="google" withIcon onClick={start}>
					Google로 시작하기
				</SocialButton>
				<p className={styles.terms}>
					{/* TODO: 약관·개인정보처리방침 문서가 생기면 연결 */}
					시작하면 <a href="#">이용약관</a>과 <a href="#">개인정보처리방침</a>에 동의하는 것으로 봐요.
				</p>
			</ScreenFooter>
		</Screen>
	);
}
