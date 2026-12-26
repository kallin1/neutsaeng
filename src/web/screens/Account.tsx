import { useState } from "react";
import { Link, useNavigate, useRevalidator, useRouteLoaderData } from "react-router";
import { BottomSheet, SheetText, SheetTitle } from "../components/BottomSheet.tsx";
import { CandleAvatar } from "../components/CandleAvatar.tsx";
import { OutlineButton } from "../components/OutlineButton.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { TextField } from "../components/TextField.tsx";
import { BackButton, TopBar } from "../components/TopBar.tsx";
import { monthDay } from "../format.ts";
import { nameErrorMessage, updateDisplayName } from "../me.ts";
import type { AccountView } from "../../shared/me.ts";
import { logout, withdraw } from "../session.ts";
import { useToLogin } from "../useToLogin.ts";
import styles from "./Account.module.css";

const PROVIDER_LABEL = { kakao: "카카오", google: "Google" } as const;

export function Account() {
	const navigate = useNavigate();
	const toLogin = useToLogin();
	const session = useRouteLoaderData("session") as AccountView | undefined;
	const revalidator = useRevalidator();
	const name = session?.displayName ?? "";
	const [leaving, setLeaving] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);
	const [withdrawing, setWithdrawing] = useState(false);
	const [editing, setEditing] = useState(false);
	const [draftName, setDraftName] = useState(name);
	const [nameNotice, setNameNotice] = useState<string | null>(null);
	const [savingName, setSavingName] = useState(false);
	// 연결된 소셜 계정이 없으면 제공자 표시를 뺀다.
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
		if (!result.ok) {
			setSavingName(false);
			if (result.error === "unauthorized") return toLogin();
			return setNameNotice(nameErrorMessage(result.error));
		}
		await revalidator.revalidate();
		setSavingName(false);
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
		<Screen label="내 계정" bar={<TopBar left={<BackButton fallback="/home" />} />}>
			<h1 className={styles.title}>내 계정</h1>

			<section className={styles.profileCard}>
				<div className={styles.profile}>
					<CandleAvatar name={name} />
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
			</section>

			<div className={styles.menu}>
				<button type="button" className={styles.menuItem} onClick={openNameSheet}>
					<span>친구에게 보일 이름</span>
					<span className={styles.menuValue}>{name} ›</span>
				</button>
				<Link to="/friends" className={styles.menuItem}>
					<span>친구 목록</span>
					<span className={styles.menuValue}>›</span>
				</Link>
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
					문의: <a href="mailto:conoz3hang@gmail.com">conoz3hang@gmail.com</a>
					<br />
					<Link to="/privacy">개인정보처리방침</Link>
				</div>
			</ScreenFooter>

			<BottomSheet open={editing} onClose={() => setEditing(false)} label="이름 바꾸기" placement="center">
				<SheetTitle>친구에게 보일 이름</SheetTitle>
				<TextField id="display-name" label="이름 (10자)" value={draftName} onChange={setDraftName} maxLength={10} accent="muted" />
				{nameNotice && (
					<p className={styles.notice} role="alert">
						{nameNotice}
					</p>
				)}
				<div className={styles.sheetButtons}>
					<OutlineButton onClick={() => setEditing(false)}>취소</OutlineButton>
					<button type="button" className={styles.save} onClick={() => void saveName()} disabled={savingName}>
						{savingName ? "저장 중…" : "저장"}
					</button>
				</div>
			</BottomSheet>

			<BottomSheet open={leaving} onClose={() => setLeaving(false)} label="탈퇴 확인">
				<SheetTitle size="lg">진짜 탈퇴할까요?</SheetTitle>
				<SheetText tone="ink">
					기록, 한 줄 기록, 결과 카드가 모두 지워지고 되돌릴 수 없어요.
					{provider && ` ${provider} 연결도 함께 끊겨요.`}
				</SheetText>
				<div className={styles.sheetButtons}>
					<OutlineButton onClick={() => setLeaving(false)}>남을래요</OutlineButton>
					<button type="button" className={styles.confirmLeave} disabled={withdrawing} onClick={() => void confirmWithdraw()}>
						탈퇴
					</button>
				</div>
			</BottomSheet>
		</Screen>
	);
}
