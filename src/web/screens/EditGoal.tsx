import { useState } from "react";
import { useNavigate } from "react-router";
import { Card } from "../components/Card.tsx";
import { PrimaryButton } from "../components/PrimaryButton.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { TextButton } from "../components/TextButton.tsx";
import { FieldHint, TextField } from "../components/TextField.tsx";
import { editGoal } from "../mock.ts";
import { useMockState } from "../state.tsx";
import styles from "./EditGoal.module.css";

export function EditGoal() {
	const navigate = useNavigate();
	const state = useMockState();
	// 시안처럼 고치는 중인 예시 값으로 시작한다.
	const [draft, setDraft] = useState(editGoal.draft);

	const save = () => {
		if (draft.trim()) state.setGoal(draft.trim());
		navigate("/home");
	};

	return (
		<Screen label="목표 고치기">
			<TextButton to="/home" variant="back">
				← 홈
			</TextButton>
			<div className={styles.head}>
				<h1 className={styles.title}>목표 고치기</h1>
				<div className={styles.sub}>첫날 판정(내일 새벽 2시) 전까지만 고칠 수 있어요.</div>
			</div>
			<TextField id="goal" label="목표" value={draft} onChange={setDraft} maxLength={20} size="lg">
				<FieldHint>지금 목표: {state.goal}</FieldHint>
			</TextField>
			<Card tone="orangeSoft" shadow={false} padding="14px 16px" gap={6}>
				<div className={styles.warnTitle}>친구 {editGoal.bettorCount}명이 이미 걸었어요</div>
				<div className={styles.warnText}>
					목표를 바꾸면 건 친구들 화면에 "목표 바뀜"이 뜨고, 친구들은 베팅을 한 번 다시 고를 수 있어요.
				</div>
			</Card>
			<ScreenFooter>
				<PrimaryButton onClick={save}>저장</PrimaryButton>
				<TextButton to="/home">그냥 둘래요</TextButton>
			</ScreenFooter>
		</Screen>
	);
}
