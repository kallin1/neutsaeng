import { useState } from "react";
import { useNavigate } from "react-router";
import { PrimaryButton } from "../components/PrimaryButton.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { TextButton } from "../components/TextButton.tsx";
import { FieldHint, TextField } from "../components/TextField.tsx";
import { goalChips } from "../mock.ts";
import { useMockState } from "../state.tsx";
import styles from "./Goal.module.css";

export function Goal() {
	const navigate = useNavigate();
	const state = useMockState();
	const [goal, setGoal] = useState(state.goal);
	const [name, setName] = useState(state.name);

	const confirm = () => {
		// 빈 값이면 이전 값을 그대로 둔다(예시 데이터 수준).
		if (goal.trim()) state.setGoal(goal.trim());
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
				<PrimaryButton onClick={confirm}>이걸로 확정</PrimaryButton>
				<div className={styles.note}>오늘부터 바로 시작. 목표는 기간 중 하루, 한 번만 고칠 수 있어요.</div>
			</ScreenFooter>
		</Screen>
	);
}
