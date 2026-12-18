import { useState } from "react";
import { useNavigate, useRouteLoaderData } from "react-router";
import { Avatar } from "../components/Avatar.tsx";
import { BottomSheet, SheetText, SheetTitle } from "../components/BottomSheet.tsx";
import { Card } from "../components/Card.tsx";
import { OutlineButton } from "../components/OutlineButton.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { TextButton } from "../components/TextButton.tsx";
import { monthDay } from "../format.ts";
import { me } from "../mock.ts";
import { logout, withdraw, type Me } from "../session.ts";
import { useMockState } from "../state.tsx";
import styles from "./Account.module.css";

const PROVIDER_LABEL = { kakao: "카카오", google: "Google" } as const;

export function Account() {
	const navigate = useNavigate();
	const { name } = useMockState();
	const [leaving, setLeaving] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);
	const [withdrawing, setWithdrawing] = useState(false);
	// 로컬 개발용 사용자는 제공자가 없어 예시 값을 쓴다.
	const provider = (useRouteLoaderData("session") as Me | undefined)?.provider ?? me.loginProvider;

	const confirmWithdraw = async () => {
		setWithdrawing(true);
		if (await withdraw()) {
			navigate("/", { replace: true });
			return;
		}
		setWithdrawing(false);
		setLeaving(false);
		setNotice("탈퇴하지 못했어요. 다시 시도해 주세요.");
	};

	return (
		<Screen label="내 계정">
			<TextButton to="/home" variant="back">
				← 홈
			</TextButton>
			<h1 className={styles.title}>내 계정</h1>

			<Card padding="16px" gap={0}>
				<div className={styles.profile}>
					<Avatar name={name} size="lg" />
					<div className={styles.profileText}>
						<div className={styles.name}>{name}</div>
						<div className={styles.meta}>
							<span className={styles.provider}>{PROVIDER_LABEL[provider]}</span>로 로그인 ·{" "}
							{monthDay(me.joinedDate)} 가입
						</div>
					</div>
				</div>
			</Card>

			{/* TODO: 이름 바꾸기, 문의하기 */}
			<div className={styles.menu}>
				<button type="button" className={styles.menuItem}>
					<span>친구에게 보일 이름</span>
					<span className={styles.menuValue}>{name} ›</span>
				</button>
				<button type="button" className={styles.menuItem}>
					<span>문의하기</span>
					<span className={styles.menuValue}>›</span>
				</button>
			</div>

			<ScreenFooter>
				{notice && (
					<p className={styles.notice} role="alert">
						{notice}
					</p>
				)}
				<OutlineButton onClick={() => void logout().then(() => navigate("/"))}>로그아웃</OutlineButton>
				<button type="button" className={styles.leave} onClick={() => setLeaving(true)}>
					탈퇴하기
				</button>
				<div className={styles.terms}>
					{/* TODO: 약관·개인정보처리방침 문서가 생기면 연결 */}
					<a href="#">이용약관</a> · <a href="#">개인정보처리방침</a>
				</div>
			</ScreenFooter>

			<BottomSheet open={leaving} onClose={() => setLeaving(false)} label="탈퇴 확인" thick>
				<SheetTitle size="lg">진짜 탈퇴할까요?</SheetTitle>
				<SheetText tone="ink">
					기록, 한 줄 기록, 결과 카드가 모두 지워지고 되돌릴 수 없어요. {PROVIDER_LABEL[provider]} 연결도
					함께 끊겨요.
				</SheetText>
				<div className={styles.sheetButtons}>
					<button type="button" className={styles.stay} onClick={() => setLeaving(false)}>
						남을래요
					</button>
					<button type="button" className={styles.confirmLeave} disabled={withdrawing} onClick={() => void confirmWithdraw()}>
						탈퇴
					</button>
				</div>
			</BottomSheet>
		</Screen>
	);
}
