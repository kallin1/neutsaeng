import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Card } from "../components/Card.tsx";
import { PrimaryButton } from "../components/PrimaryButton.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { TextButton } from "../components/TextButton.tsx";
import { FieldHint, TextField } from "../components/TextField.tsx";
import { fetchGoal, goalErrorMessage, saveGoal } from "../goal.ts";
import { fetchMeView } from "../me.ts";
import { useMockState } from "../state.tsx";
import styles from "./EditGoal.module.css";

export function EditGoal() {
	const navigate = useNavigate();
	const state = useMockState();
	const [current, setCurrent] = useState<string | null>(null);
	const [draft, setDraft] = useState("");
	const [saving, setSaving] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);
	// 서버가 오늘 고칠 수 있다고 답하기 전에는 저장 버튼을 막는다.
	const [editable, setEditable] = useState(false);
	const [betCount, setBetCount] = useState(0);

	useEffect(() => {
		let active = true;
		// 경고 문구용 베팅 수. 못 받으면 경고만 숨긴다.
		void fetchMeView().then((r) => {
			if (active && r.ok) setBetCount(r.me.betCount);
		});
		fetchGoal().then((result) => {
			if (!active) return;
			if (!result.ok) {
				if (result.error === "no_goal") return navigate("/goal", { replace: true });
				if (result.error === "unauthorized") return navigate("/login");
				return setNotice(goalErrorMessage(result.error));
			}
			setCurrent(result.goal.text);
			setDraft(result.goal.text);
			setEditable(result.goal.editableToday);
			if (!result.goal.editableToday) {
				setNotice(goalErrorMessage(result.goal.edited ? "already_edited" : "edit_not_allowed"));
			}
		});
		return () => {
			active = false;
		};
	}, [navigate]);

	const save = async () => {
		if (saving || !editable) return;
		setSaving(true);
		const result = await saveGoal("PUT", draft);
		setSaving(false);
		if (!result.ok) {
			if (result.error === "no_goal") return navigate("/goal");
			if (result.error === "unauthorized") return navigate("/login");
			// 다시 눌러도 안 되는 거절이면 버튼을 막는다.
			if (["edit_not_allowed", "already_edited", "season_over"].includes(result.error)) setEditable(false);
			return setNotice(goalErrorMessage(result.error));
		}
		state.setGoal(result.goal.text);
		navigate("/home");
	};

	return (
		<Screen label="목표 고치기">
			<TextButton to="/home" variant="back">
				← 홈
			</TextButton>
			<div className={styles.head}>
				<h1 className={styles.title}>목표 고치기</h1>
				<div className={styles.sub}>베팅 마감일까지 한 번만 고칠 수 있어요.</div>
			</div>
			<TextField id="goal" label="목표" value={draft} onChange={setDraft} maxLength={20} size="lg">
				{current && <FieldHint>지금 목표: {current}</FieldHint>}
			</TextField>
			{betCount > 0 && (
				<Card tone="orangeSoft" shadow={false} padding="14px 16px" gap={6}>
					<div className={styles.warnTitle}>친구 {betCount}명이 이미 걸었어요</div>
					<div className={styles.warnText}>
						목표를 바꾸면 건 친구들 화면에 "목표 바뀜"이 뜨고, 친구들은 베팅을 한 번 다시 고를 수 있어요.
					</div>
				</Card>
			)}
			<ScreenFooter>
				{notice && (
					<p className={styles.notice} role="alert">
						{notice}
					</p>
				)}
				<PrimaryButton onClick={save} disabled={saving || !editable}>
					저장
				</PrimaryButton>
				<TextButton to="/home">그냥 둘래요</TextButton>
			</ScreenFooter>
		</Screen>
	);
}
