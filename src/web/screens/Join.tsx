import { type ReactNode, useState } from "react";
import { useNavigate } from "react-router";
import { PrimaryButton } from "../components/PrimaryButton.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { TextButton } from "../components/TextButton.tsx";
import { TextField } from "../components/TextField.tsx";
import { nameErrorMessage } from "../me.ts";
import { join, type JoinConsent } from "../session.ts";
import styles from "./Join.module.css";

const NONE: JoinConsent = { over14: false, agreePrivacy: false, agreeTransfer: false };

function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
	return (
		<label className={styles.check}>
			<input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
			<span>{children}</span>
		</label>
	);
}

/**
 * 처음 로그인한 사람이 사용자를 만들기 전에 이름, 만 14세 이상 확인, 개인정보 수집·이용과 국외 이전 동의를 받는다.
 * 셋 다 필수다(동의하지 않으면 가입 불가). 로그인 콜백이 가입 쿠키를 주고 여기로 보낸다.
 */
export function Join() {
	const navigate = useNavigate();
	const [name, setName] = useState("");
	const [consent, setConsent] = useState(NONE);
	const [saving, setSaving] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);

	const all = consent.over14 && consent.agreePrivacy && consent.agreeTransfer;
	const set = (key: keyof JoinConsent) => (v: boolean) => setConsent((c) => ({ ...c, [key]: v }));

	const submit = async () => {
		if (saving) return;
		setSaving(true);
		const result = await join(name, consent);
		setSaving(false);
		if (result.ok) return navigate(result.next, { replace: true });
		if (result.error === "join_expired") return navigate("/login?error=join_expired", { replace: true });
		if (result.error === "not_open") return navigate("/login?error=not_open", { replace: true });
		if (result.error === "age_not_confirmed") return setNotice("만 14세 이상만 가입할 수 있어요.");
		if (result.error === "consent_required") return setNotice("필수 항목에 모두 동의해야 가입할 수 있어요.");
		setNotice(nameErrorMessage(result.error));
	};

	return (
		<Screen label="가입">
			<TextButton to="/login" variant="back">
				← 뒤로
			</TextButton>
			<h1 className={styles.title}>친구에게 보일 이름</h1>
			<TextField id="display-name" label="이름 (10자)" value={name} onChange={setName} maxLength={10} accent="muted" />

			<fieldset className={styles.consent}>
				<legend className={styles.legend}>가입 동의</legend>
				<Check checked={all} onChange={(v) => setConsent({ over14: v, agreePrivacy: v, agreeTransfer: v })}>
					<strong>모두 동의</strong>
				</Check>
				<hr className={styles.divider} />
				<Check checked={consent.over14} onChange={set("over14")}>
					(필수) 만 14세 이상이에요
				</Check>
				<Check checked={consent.agreePrivacy} onChange={set("agreePrivacy")}>
					(필수) 개인정보 수집·이용에 동의해요
				</Check>
				<p className={styles.detail}>
					소셜 로그인 회원 식별자, 표시 이름, 목표·체크 기록을 회원 관리와 서비스 제공에 써요. 탈퇴하면 바로, 아니면 2027년 1월 31일에 지워요.
				</p>
				<Check checked={consent.agreeTransfer} onChange={set("agreeTransfer")}>
					(필수) 개인정보 국외 이전에 동의해요
				</Check>
				<p className={styles.detail}>
					OpenAI(미국): 목표, 한 줄 기록, 진행 상황, 베팅한 친구 이름 1명을 AI 문구를 만들 때 보내고 최대 30일 보관돼요. Cloudflare(미국 회사, 아시아·태평양 서버): 모든 정보를 저장해요.
				</p>
				<p className={styles.detail}>
					동의하지 않으면 가입할 수 없어요.{" "}
					<a href="/privacy" target="_blank" rel="noopener">
						개인정보처리방침 전체 보기
					</a>
				</p>
			</fieldset>

			<ScreenFooter gap="sm">
				{notice && (
					<p className={styles.notice} role="alert">
						{notice}
					</p>
				)}
				<PrimaryButton onClick={() => void submit()} disabled={saving || !all || name.trim() === ""}>
					{saving ? "저장 중…" : "시작하기"}
				</PrimaryButton>
			</ScreenFooter>
		</Screen>
	);
}
