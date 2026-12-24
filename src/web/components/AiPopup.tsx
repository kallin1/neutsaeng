import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import { fireConfetti } from "../confetti.ts";
import { isSoundOn, playRevealSound, setSoundOn } from "../sound.ts";
import { CLAP_RAIN_MS, ClapRain } from "./ClapRain.tsx";
import type { CopyKind } from "./CopyCard.tsx";
import styles from "./AiPopup.module.css";

/** 도장·이모지·제목은 고정 문구(시안). 본문만 AI 문구다 */
const LINES: Record<CopyKind, readonly { stamp: string; emoji: string; title: string }[]> = {
	praise: [
		{ stamp: "생존 신고 완료", emoji: "🔥", title: "기적의 인간 탄생!" },
		{ stamp: "기적의 인간", emoji: "🏆", title: "갓생 레이더 포착!" },
		{ stamp: "생존 신고 완료", emoji: "🚀", title: "촛불 화력 미쳤다!" },
	],
	roast: [
		{ stamp: "초심 증발", emoji: "💀", title: "초심이 로그아웃 했습니다" },
		{ stamp: "실패는 어제의 나", emoji: "🫠", title: "이거 실화냐?" },
		{ stamp: "초심 증발", emoji: "😮‍💨", title: "뇌: 오늘은 좀 쉬자" },
	],
};

/** 같은 날엔 다시 열어도 같은 줄이 나오게 판정일로 고른다 */
export function popupLineOf(kind: CopyKind, judgeDate: string) {
	const lines = LINES[kind];
	const day = Number(judgeDate.slice(-2)) || 0;
	return lines[day % lines.length]!;
}

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

type Props = {
	kind: CopyKind;
	judgeDate: string;
	/** null 이면 문구 만드는 중 */
	text: string | null;
	note: string | null;
	/** 사용자가 누른 직후에 열렸는지. 소리는 누른 뒤에만 낸다 */
	pressed: boolean;
	onClose: () => void;
};

/** 칭찬·돌려까기 팝업. 열릴 때 칭찬은 컨페티, 돌려까기는 날아가는 박수 */
export function AiPopup({ kind, judgeDate, text, note, pressed, onClose }: Props) {
	const closeRef = useRef<HTMLButtonElement>(null);
	const [claps, setClaps] = useState(false);
	const [soundOn, setSoundOnState] = useState(() => isSoundOn());
	const line = popupLineOf(kind, judgeDate);

	useEffect(() => {
		closeRef.current?.focus({ preventScroll: true });
		if (pressed) playRevealSound(kind);
		if (prefersReducedMotion()) return;
		if (kind === "praise") {
			void fireConfetti();
			return;
		}
		setClaps(true);
		const timer = window.setTimeout(() => setClaps(false), CLAP_RAIN_MS);
		return () => window.clearTimeout(timer);
	}, [kind, pressed]);

	useEffect(() => {
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);

	function toggleSound() {
		setSoundOn(!soundOn);
		setSoundOnState(!soundOn);
	}

	return createPortal(
		<>
			<div className={styles.backdrop} onClick={(e) => e.target === e.currentTarget && onClose()}>
				<div className={`${styles.card} ${styles[kind]}`} role="dialog" aria-modal="true" aria-labelledby="ai-popup-title">
					<button type="button" className={styles.sound} onClick={toggleSound} aria-label="소리 끄기" aria-pressed={!soundOn}>
						{soundOn ? "🔊" : "🔇"}
					</button>
					<div className={styles.stamp}>{line.stamp}</div>
					<span className={styles.emoji} aria-hidden="true">
						{line.emoji}
					</span>
					<h2 id="ai-popup-title" className={styles.title}>
						{line.title}
					</h2>
					<p className={styles.msg}>{text ?? (kind === "praise" ? "칭찬 만드는 중…" : "돌려까기 만드는 중…")}</p>
					{note && <p className={styles.note}>“{note}”</p>}
					<button ref={closeRef} type="button" className={styles.close} onClick={onClose}>
						깔끔하게 홈으로 돌아가기
					</button>
					{text && (
						<Link to={`/card/day?date=${judgeDate}`} className={styles.share}>
							이 카드 공유하기
						</Link>
					)}
				</div>
			</div>
			{claps && <ClapRain delay={0} />}
		</>,
		document.body,
	);
}
