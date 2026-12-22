import { useState } from "react";
import { useNavigate, useRouteLoaderData } from "react-router";
import { PrimaryButton } from "../components/PrimaryButton.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { TextButton } from "../components/TextButton.tsx";
import { FieldHint, TextField } from "../components/TextField.tsx";
import { goalErrorMessage, saveGoal } from "../goal.ts";
import { nameErrorMessage, updateDisplayName } from "../me.ts";
import type { Me } from "../session.ts";
import { useMockState } from "../state.tsx";
import styles from "./Goal.module.css";

/** 추천 칩 */
const GOAL_CHIPS = ["하루 30분 운동", "책 20쪽 읽기", "물 2리터 마시기", "포트폴리오 1페이지", "새벽 1시 전에 자기"] as const;

export function Goal() {
	const navigate = useNavigate();
	const state = useMockState();
	// 로그인한 사용자는 서버에 저장된 이름으로 시작한다(로컬 개발용 사용자는 예시 이름).
	const savedName = (useRouteLoaderData("session") as Me | undefined)?.displayName ?? state.name;
	const [goal, setGoal] = useState("");
	const [name, setName] = useState(savedName);
	const [saving, setSaving] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);

	const confirm = async () => {
		if (saving) return;
		setSaving(true);
		// 이름을 바꿨으면 먼저 저장한다. 이름이 막히면 목표도 등록하지 않고 고치게 한다.
		const trimmedName = name.trim();
		if (trimmedName && trimmedName !== savedName) {
			const named = await updateDisplayName(trimmedName);
			if (!named.ok) {
				setSaving(false);
				if (named.error === "unauthorized") return navigate("/login");
				return setNotice(nameErrorMessage(named.error));
			}
			state.setName(named.displayName);
		}
		const result = await saveGoal("POST", goal);
		setSaving(false);
		if (!result.ok) {
			if (result.error === "goal_exists") return navigate("/home");
			if (result.error === "unauthorized") return navigate("/login");
			return setNotice(goalErrorMessage(result.error));
		}
		state.setGoal(result.goal.text);
		navigate("/start");
	};

	return (
		<Screen label="목표 등록">
			<TextButton to="/login" variant="back">
				← 뒤로
			</TextButton>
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
