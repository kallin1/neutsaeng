import { useCallback, useEffect, useState } from "react";
import { useNavigate, useRevalidator, useRouteLoaderData } from "react-router";
import type { AccountView } from "../../shared/me.ts";
import { isSharePath, previousPath } from "../back.ts";
import { PrimaryButton } from "../components/PrimaryButton.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { FieldHint, TextField } from "../components/TextField.tsx";
import { BackButton, BarLogo, MenuButton, TopBar } from "../components/TopBar.tsx";
import { fetchGoal, goalErrorMessage, saveGoal } from "../goal.ts";
import { nameErrorMessage, updateDisplayName } from "../me.ts";
import styles from "./Goal.module.css";

/** 추천 칩 */
const GOAL_CHIPS = ["하루 30분 운동", "책 20쪽 읽기", "물 2리터 마시기", "포트폴리오 1페이지", "새벽 1시 전에 자기"] as const;

export function Goal() {
	const navigate = useNavigate();
	// 서버에 저장된 이름으로 시작한다.
	const savedName = (useRouteLoaderData("session") as AccountView | undefined)?.displayName ?? "";
	const revalidator = useRevalidator();
	const [goal, setGoal] = useState("");
	const [name, setName] = useState(savedName);
	const [saving, setSaving] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);
	// 이미 목표가 있는지 확인하기 전에는 입력 화면을 그리지 않는다(있으면 홈으로 보낸다).
	const [checking, setChecking] = useState(true);
	const [fromShare] = useState(() => isSharePath(previousPath()));
	// 이 화면을 남기면 로그인 화면의 ← 가 보던 공유 화면으로 가지 못한다
	const toLogin = useCallback(() => void navigate("/login", { replace: true }), [navigate]);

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
		// 이름을 바꿨으면 먼저 저장한다. 이름이 막히면 목표도 등록하지 않고 고치게 한다.
		const trimmedName = name.trim();
		if (trimmedName && trimmedName !== savedName) {
			const named = await updateDisplayName(trimmedName);
			if (!named.ok) {
				setSaving(false);
				if (named.error === "unauthorized") return toLogin();
				return setNotice(nameErrorMessage(named.error));
			}
			await revalidator.revalidate();
		}
		const result = await saveGoal("POST", goal);
		setSaving(false);
		if (!result.ok) {
			if (result.error === "goal_exists") return navigate("/home");
			if (result.error === "unauthorized") return toLogin();
			return setNotice(goalErrorMessage(result.error));
		}
		navigate("/start");
	};

	const bar = <TopBar left={fromShare ? <BackButton fallback="/home" /> : <BarLogo />} right={<MenuButton />} />;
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
			<TextField id="nick" label="친구에게 보일 이름" value={name} onChange={setName} maxLength={10} accent="muted" />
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
