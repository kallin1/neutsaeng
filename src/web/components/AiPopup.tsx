import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import { fireConfetti, preloadConfetti } from "../confetti.ts";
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

/** 문구를 기다리는 동안 돌아가며 바뀌는 줄. AI 가 몇 초 걸린다는 걸 요란하게 알린다 */
const WAITING: Record<CopyKind, { title: string; lines: readonly string[] }> = {
	praise: {
		title: "칭찬해드릴게요!!",
		lines: ["잠시만요!! 칭찬 거리 찾는 중…", "두구두구두구두구…", "이 정도면 칭찬 각이다…", "거의 다 왔어요!! 조금만!!"],
	},
	roast: {
		title: "돌려까기 장전 중!!",
		lines: ["잠시만요!! 할 말이 많아서…", "두구두구두구두구…", "어디서부터 말해야 할지…", "거의 다 왔어요!! 각오하세요!!"],
	},
};
const WAITING_LINE_MS = 1_400;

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
	/** null 이면 문구를 기다리는 중(두구두구). 오면 도장·제목·본문·효과가 한 번에 나온다 */
	text: string | null;
	note: string | null;
	/**
	 * 사용자가 누른 뒤에 열렸는지. 소리는 누른 뒤에만 낸다.
	 * 누른 클릭 처리 안에서 primeRevealSound 로 소리를 깨워 둬야 문구가 늦게 와도 소리가 난다
	 */
	pressed: boolean;
	onClose: () => void;
};

/** 칭찬·돌려까기 팝업. 공개될 때 칭찬은 컨페티, 돌려까기는 날아가는 박수 */
export function AiPopup({ kind, judgeDate, text, note, pressed, onClose }: Props) {
	const closeRef = useRef<HTMLButtonElement>(null);
	const [claps, setClaps] = useState(false);
	const [soundOn, setSoundOnState] = useState(() => isSoundOn());
	const [waitingLine, setWaitingLine] = useState(0);
	const ready = text !== null;
	const line = popupLineOf(kind, judgeDate);
	const waiting = WAITING[kind];

	// 기다리는 동안 줄을 바꾼다
	useEffect(() => {
		if (ready) return;
		if (kind === "praise") preloadConfetti();
		const id = window.setInterval(() => setWaitingLine((n) => (n + 1) % waiting.lines.length), WAITING_LINE_MS);
		return () => window.clearInterval(id);
	}, [ready, kind, waiting.lines.length]);

	// 문구가 오면 한 번에 공개: 소리, 효과, 닫기 버튼에 포커스
	useEffect(() => {
		if (!ready) return;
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
	}, [ready, kind, pressed]);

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
			{/* 기다리는 동안 바깥을 눌러도 닫지 않는다(공개 전에 나가 버리지 않게). Esc 는 닫힌다 */}
			<div className={styles.backdrop} onClick={(e) => ready && e.target === e.currentTarget && onClose()}>
				<div
					className={`${styles.card} ${styles[kind]} ${ready ? styles.revealed : styles.waiting}`}
					role="dialog"
					aria-modal="true"
					aria-labelledby="ai-popup-title"
					aria-busy={!ready}
				>
					<button type="button" className={styles.sound} onClick={toggleSound} aria-label="소리 끄기" aria-pressed={!soundOn}>
						{soundOn ? "🔊" : "🔇"}
					</button>
					{ready ? (
						<>
							<div className={styles.stamp}>{line.stamp}</div>
							<span className={styles.emoji} aria-hidden="true">
								{line.emoji}
							</span>
							<h2 id="ai-popup-title" className={styles.title}>
								{line.title}
							</h2>
							<p className={styles.msg}>{text}</p>
							{note && <p className={styles.note}>“{note}”</p>}
							<button ref={closeRef} type="button" className={styles.close} onClick={onClose}>
								깔끔하게 홈으로 돌아가기
							</button>
							<Link to={`/card/day?date=${judgeDate}`} className={styles.share}>
								이 카드 공유하기
							</Link>
						</>
					) : (
						<>
							<span className={styles.drum} aria-hidden="true">
								🥁
							</span>
							<h2 id="ai-popup-title" className={styles.waitTitle}>
								{waiting.title}
							</h2>
							<p className={styles.waitLine} role="status">
								{waiting.lines[waitingLine]}
							</p>
							<div className={styles.dots} aria-hidden="true">
								<span />
								<span />
								<span />
							</div>
						</>
					)}
				</div>
			</div>
			{claps && <ClapRain delay={0} />}
		</>,
		document.body,
	);
}
