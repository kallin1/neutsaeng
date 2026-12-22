import { useState } from "react";
import { useNavigate, useRouteLoaderData } from "react-router";
import { Avatar } from "../components/Avatar.tsx";
import { BottomSheet, SheetText, SheetTitle } from "../components/BottomSheet.tsx";
import { Card } from "../components/Card.tsx";
import { OutlineButton } from "../components/OutlineButton.tsx";
import { PrimaryButton } from "../components/PrimaryButton.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { TextButton } from "../components/TextButton.tsx";
import { TextField } from "../components/TextField.tsx";
import { monthDay } from "../format.ts";
import { nameErrorMessage, updateDisplayName } from "../me.ts";
import { logout, withdraw, type Me } from "../session.ts";
import { useMockState } from "../state.tsx";
import styles from "./Account.module.css";

const PROVIDER_LABEL = { kakao: "카카오", google: "Google" } as const;

export function Account() {
	const navigate = useNavigate();
	const state = useMockState();
	const session = useRouteLoaderData("session") as Me | undefined;
	const [name, setName] = useState(session?.displayName ?? state.name);
	const [leaving, setLeaving] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);
	const [withdrawing, setWithdrawing] = useState(false);
	const [editing, setEditing] = useState(false);
	const [draftName, setDraftName] = useState(name);
	const [nameNotice, setNameNotice] = useState<string | null>(null);
	const [savingName, setSavingName] = useState(false);
	// 로컬 개발용 사용자는 제공자가 없다.
	const provider = session?.provider ? PROVIDER_LABEL[session.provider] : null;

	const openNameSheet = () => {
		setDraftName(name);
		setNameNotice(null);
		setEditing(true);
	};

	const saveName = async () => {
		if (savingName) return;
		setSavingName(true);
		const result = await updateDisplayName(draftName);
		setSavingName(false);
		if (!result.ok) {
			if (result.error === "unauthorized") return navigate("/login");
			return setNameNotice(nameErrorMessage(result.error));
		}
		setName(result.displayName);
		state.setName(result.displayName);
		setEditing(false);
	};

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
						{session && (
							<div className={styles.meta}>
								{provider && (
									<>
										<span className={styles.provider}>{provider}</span>로 로그인 ·{" "}
									</>
								)}
								{monthDay(session.joinedDate)} 가입
							</div>
						)}
					</div>
				</div>
			</Card>

			{/* TODO: 문의하기 */}
			<div className={styles.menu}>
				<button type="button" className={styles.menuItem} onClick={openNameSheet}>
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

			<BottomSheet open={editing} onClose={() => setEditing(false)} label="이름 바꾸기">
				<SheetTitle>친구에게 보일 이름</SheetTitle>
				<TextField id="display-name" label="이름 (10자)" value={draftName} onChange={setDraftName} maxLength={10} accent="muted" />
				{nameNotice && (
					<p className={styles.notice} role="alert">
						{nameNotice}
					</p>
				)}
				<PrimaryButton onClick={() => void saveName()} disabled={savingName}>
					{savingName ? "저장 중…" : "저장"}
				</PrimaryButton>
			</BottomSheet>

			<BottomSheet open={leaving} onClose={() => setLeaving(false)} label="탈퇴 확인" thick>
				<SheetTitle size="lg">진짜 탈퇴할까요?</SheetTitle>
				<SheetText tone="ink">
					기록, 한 줄 기록, 결과 카드가 모두 지워지고 되돌릴 수 없어요.
					{provider && ` ${provider} 연결도 함께 끊겨요.`}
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
