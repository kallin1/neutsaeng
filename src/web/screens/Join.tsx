import { useState } from "react";
import { useNavigate } from "react-router";
import { PrimaryButton } from "../components/PrimaryButton.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { TextButton } from "../components/TextButton.tsx";
import { TextField } from "../components/TextField.tsx";
import { nameErrorMessage } from "../me.ts";
import { join } from "../session.ts";
import styles from "./Join.module.css";

/** 처음 로그인한 사람이 사용자를 만들기 전에 이름과 만 14세 이상 확인을 받는다. 로그인 콜백이 가입 쿠키를 주고 여기로 보낸다. */
export function Join() {
	const navigate = useNavigate();
	const [name, setName] = useState("");
	const [over14, setOver14] = useState(false);
	const [saving, setSaving] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);

	const submit = async () => {
		if (saving) return;
		setSaving(true);
		const result = await join(name, over14);
		setSaving(false);
		if (result.ok) return navigate(result.next, { replace: true });
		if (result.error === "join_expired") return navigate("/login?error=join_expired", { replace: true });
		setNotice(result.error === "age_not_confirmed" ? "만 14세 이상만 가입할 수 있어요." : nameErrorMessage(result.error));
	};

	return (
		<Screen label="가입">
			<TextButton to="/login" variant="back">
				← 뒤로
			</TextButton>
			<h1 className={styles.title}>친구에게 보일 이름</h1>
			<TextField id="display-name" label="이름 (10자)" value={name} onChange={setName} maxLength={10} accent="muted" />
			<label className={styles.check}>
				<input type="checkbox" checked={over14} onChange={(e) => setOver14(e.target.checked)} />
				만 14세 이상이에요
			</label>
			<ScreenFooter gap="sm">
				{notice && (
					<p className={styles.notice} role="alert">
						{notice}
					</p>
				)}
				<PrimaryButton onClick={() => void submit()} disabled={saving || !over14 || name.trim() === ""}>
					{saving ? "저장 중…" : "시작하기"}
				</PrimaryButton>
			</ScreenFooter>
		</Screen>
	);
}
