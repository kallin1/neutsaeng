import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { isSharePath, previousPath } from "../back.ts";
import { PrimaryButton } from "../components/PrimaryButton.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { FieldHint, TextField } from "../components/TextField.tsx";
import { BackButton, BarLogo, MenuButton, TopBar } from "../components/TopBar.tsx";
import { fetchGoal, goalErrorMessage, saveGoal } from "../goal.ts";
import { rememberFirstShare } from "../firstShare.ts";
import { shareGoalWith } from "../friends.ts";
import { forgetShare, pendingShare, type PendingShare } from "../pendingShare.ts";
import { recordShareView } from "../shareApi.ts";
import { useToLogin } from "../useToLogin.ts";
import styles from "./Goal.module.css";

/** 추천 칩 */
const GOAL_CHIPS = ["하루 30분 운동", "책 20쪽 읽기", "물 2리터 마시기", "포트폴리오 1페이지", "새벽 1시 전에 자기"] as const;

/** 목표는 이미 저장됐으니 공유 응답이 늦어도 이만큼만 기다린다 */
const SHARE_WAIT_MS = 4000;

/** 로그인 전에 링크를 연 사람은 연 기록이 없어 공유할 수 없으므로, 기록부터 남기고 공유한다 */
async function shareWithFriend({ shareId }: PendingShare): Promise<void> {
	const { shareTo } = await recordShareView(shareId);
	if (shareTo) await shareGoalWith(shareTo);
}

export function Goal() {
	const navigate = useNavigate();
	const toLogin = useToLogin();
	const [goal, setGoal] = useState("");
	const [saving, setSaving] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);
	// 이미 목표가 있는지 확인하기 전에는 입력 화면을 그리지 않는다(있으면 홈으로 보낸다).
	const [checking, setChecking] = useState(true);
	const [fromShare] = useState(() => isSharePath(previousPath()));

	// 공유 화면에서 "나도 목표 세우고 공유하기"로 온 사람. 여기서 끌 수 있다
	const [friend] = useState(() => pendingShare());
	const [sharing, setSharing] = useState(true);

	useEffect(() => {
		let active = true;
		void fetchGoal().then((result) => {
			if (!active) return;
			if (result.ok) return navigate("/home", { replace: true });
			if (result.error === "unauthorized") return toLogin();
			// 목표가 없거나 확인하지 못했으면 등록 화면을 보여준다(저장할 때 서버가 다시 막는다).
			setChecking(false);
		});
		return () => {
			active = false;
		};
	}, [navigate, toLogin]);

	const confirm = async () => {
		if (saving) return;
		setSaving(true);
		const result = await saveGoal("POST", goal);
		// 공유에 실패해도 목표는 저장됐으니 넘어간다. 친구 목록에서 다시 공유할 수 있다
		if (result.ok && friend && sharing) {
			await Promise.race([shareWithFriend(friend), new Promise((resolve) => setTimeout(resolve, SHARE_WAIT_MS))]);
		}
		if (result.ok) forgetShare();
		setSaving(false);
		if (!result.ok) {
			if (result.error === "goal_exists") return navigate("/home");
			if (result.error === "unauthorized") return toLogin();
			return setNotice(goalErrorMessage(result.error));
		}
		rememberFirstShare();
		navigate("/start");
	};

	// 목표가 없으면 홈이 다시 이 화면으로 보내 쓰던 목표가 지워진다. 로고를 눌러도 제자리에 둔다
	const bar = <TopBar left={fromShare ? <BackButton fallback="/home" /> : <BarLogo to="/goal" />} right={<MenuButton />} />;
	if (checking) return <Screen label="목표 등록" bar={bar}>{null}</Screen>;

	return (
		<Screen label="목표 등록" bar={bar}>
			<h1 className={styles.title}>
				남은 2026년,
				<br />
				매일 뭘 할 건데?
			</h1>
			<TextField
				id="goal"
				label="목표"
				value={goal}
				onChange={setGoal}
				maxLength={20}
				placeholder="예: 하루 30분 운동"
				size="lg"
			>
				<div className={styles.chips}>
					{GOAL_CHIPS.map((label) => (
						<button key={label} type="button" className={styles.chip} onClick={() => setGoal(label)}>
							{label}
						</button>
					))}
				</div>
				<FieldHint>매일 체크 가능한 목표를 세워보세요!</FieldHint>
			</TextField>
			<ScreenFooter gap="sm">
				{notice && (
					<p className={styles.notice} role="alert">
						{notice}
					</p>
				)}
				{friend && (
					<label className={styles.share}>
						<input type="checkbox" checked={sharing} disabled={saving} onChange={(e) => setSharing(e.target.checked)} />
						<span>{friend.name}님에게 내 목표 공유하기</span>
					</label>
				)}
				<PrimaryButton onClick={confirm} disabled={saving}>
					이걸로 확정
				</PrimaryButton>
				<div className={styles.note}>오늘부터 바로 시작. 목표는 참여 기간의 절반까지 한 번만 고칠 수 있어요.</div>
			</ScreenFooter>
		</Screen>
	);
}
