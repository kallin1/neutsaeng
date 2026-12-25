import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { isSharePath, previousPath } from "../back.ts";
import { PrimaryButton } from "../components/PrimaryButton.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { FieldHint, TextField } from "../components/TextField.tsx";
import { BackButton, BarLogo, MenuButton, TopBar } from "../components/TopBar.tsx";
import { fetchGoal, goalErrorMessage, saveGoal } from "../goal.ts";
import { useToLogin } from "../useToLogin.ts";
import styles from "./Goal.module.css";

/** 추천 칩 */
const GOAL_CHIPS = ["하루 30분 운동", "책 20쪽 읽기", "물 2리터 마시기", "포트폴리오 1페이지", "새벽 1시 전에 자기"] as const;

export function Goal() {
	const navigate = useNavigate();
	const toLogin = useToLogin();
	const [goal, setGoal] = useState("");
	const [saving, setSaving] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);
	// 이미 목표가 있는지 확인하기 전에는 입력 화면을 그리지 않는다(있으면 홈으로 보낸다).
	const [checking, setChecking] = useState(true);
	const [fromShare] = useState(() => isSharePath(previousPath()));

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
		setSaving(false);
		if (!result.ok) {
			if (result.error === "goal_exists") return navigate("/home");
			if (result.error === "unauthorized") return toLogin();
			return setNotice(goalErrorMessage(result.error));
		}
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
				<FieldHint>매일 할 수 있는 크기로. 어차피 12/31이면 끝나요.</FieldHint>
			</TextField>
			<ScreenFooter gap="sm">
				{notice && (
					<p className={styles.notice} role="alert">
						{notice}
					</p>
				)}
				<PrimaryButton onClick={confirm} disabled={saving}>
					이걸로 확정
				</PrimaryButton>
				<div className={styles.note}>오늘부터 바로 시작. 목표는 베팅 마감일까지 한 번만 고칠 수 있어요.</div>
			</ScreenFooter>
		</Screen>
	);
}
