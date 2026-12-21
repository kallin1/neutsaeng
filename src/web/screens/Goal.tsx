import { useState } from "react";
import { useNavigate } from "react-router";
import { PrimaryButton } from "../components/PrimaryButton.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { TextButton } from "../components/TextButton.tsx";
import { FieldHint, TextField } from "../components/TextField.tsx";
import { goalErrorMessage, saveGoal } from "../goal.ts";
import { goalChips } from "../mock.ts";
import { useMockState } from "../state.tsx";
import styles from "./Goal.module.css";

export function Goal() {
	const navigate = useNavigate();
	const state = useMockState();
	const [goal, setGoal] = useState(state.goal);
	const [name, setName] = useState(state.name);
	const [saving, setSaving] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);

	const confirm = async () => {
		if (saving) return;
		setSaving(true);
		const result = await saveGoal("POST", goal);
		setSaving(false);
		if (!result.ok) {
			if (result.error === "goal_exists") return navigate("/home");
			if (result.error === "unauthorized") return navigate("/login");
			return setNotice(goalErrorMessage(result.error));
		}
		state.setGoal(result.goal.text);
		// TODO: 이름 변경 API(PATCH /api/me)가 생기면 서버에 저장한다. 지금은 화면 안에서만 바뀐다.
		if (name.trim()) state.setName(name.trim());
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
					{goalChips.map((label) => (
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
