import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import { isSoundOn, setSoundOn } from "../sound.ts";
import { CopyCardBody, CopyCardFrame, type CopyKind } from "./CopyCard.tsx";
import { RevealCard } from "./RevealCard.tsx";
import styles from "./AiPopup.module.css";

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

/** 팝업 이름은 지금 보이는 면의 제목을 가리킨다 */
const TITLE_ID = { waiting: "ai-popup-waiting", closed: "ai-popup-closed", open: "ai-popup-title" } as const;

type Props = {
	kind: CopyKind;
	judgeDate: string;
	/** null 이면 문구를 기다리는 중(두구두구). 오면 닫힌 카드가 나온다 */
	text: string | null;
	note: string | null;
	meme?: { memeId: string; top: string; bottom: string };
	/** 닫힌 카드를 뒤집었을 때 */
	onReveal: () => void;
	onClose: () => void;
};

/** 홈의 칭찬, roast 팝업. 두구두구 → 닫힌 카드 → 눌러서 열린 카드. 뒤집기, 소리, 효과는 RevealCard 가 맡는다 */
export function AiPopup({ kind, judgeDate, text, note, meme, onReveal, onClose }: Props) {
	const dialogRef = useRef<HTMLDivElement>(null);
	const [opened, setOpened] = useState(false);
	const [soundOn, setSoundOnState] = useState(() => isSoundOn());
	const [waitingLine, setWaitingLine] = useState(0);
	const ready = text !== null;
	const waiting = WAITING[kind];

	// 카드에 바로 포커스를 주면 테두리가 오류처럼 보여 팝업이 받는다. 뒤 화면은 inert 로 막아 Tab 이 빠져나가지 않게 한다
	useEffect(() => {
		const root = document.getElementById("root");
		root?.toggleAttribute("inert", true);
		dialogRef.current?.focus({ preventScroll: true });
		return () => void root?.toggleAttribute("inert", false);
	}, []);

	// 기다리는 동안 줄을 바꾼다
	useEffect(() => {
		if (ready) return;
		const id = window.setInterval(() => setWaitingLine((n) => (n + 1) % waiting.lines.length), WAITING_LINE_MS);
		return () => window.clearInterval(id);
	}, [ready, waiting.lines.length]);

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
		// 열기 전에는 바깥을 눌러도 닫지 않는다(못 보고 나가 버리지 않게). Esc 는 닫힌다
		<div className={styles.backdrop} onClick={(e) => opened && e.target === e.currentTarget && onClose()}>
			<div
				ref={dialogRef}
				tabIndex={-1}
				className={`${styles.card} ${ready ? styles.arrived : ""}`}
				role="dialog"
				aria-modal="true"
				aria-labelledby={TITLE_ID[!ready ? "waiting" : opened ? "open" : "closed"]}
				aria-busy={!ready}
			>
				{/* 흔들리고 뒤집히는 카드 밖에 둬야 어느 면에서나 제자리에서 눌린다 */}
				<button
					type="button"
					className={`${styles.sound} ${ready && !opened ? styles.soundOnClosed : ""}`}
					onClick={toggleSound}
					aria-label="소리 끄기"
					aria-pressed={!soundOn}
				>
					{soundOn ? "🔊" : "🔇"}
				</button>
				{ready ? (
					<RevealCard
						kind={kind}
						ready
						revealed={opened}
						onReveal={() => {
							setOpened(true);
							onReveal();
						}}
						controls={false}
						labelId={TITLE_ID.closed}
					>
						<CopyCardFrame kind={kind}>
							<CopyCardBody kind={kind} judgeDate={judgeDate} text={text} note={note} meme={meme} titleId={TITLE_ID.open} />
							<button type="button" className={styles.close} onClick={onClose}>
								홈으로 돌아가기
							</button>
							<Link to={`/card/day?date=${judgeDate}`} className={styles.share}>
								이 카드 공유하기
							</Link>
						</CopyCardFrame>
					</RevealCard>
				) : (
					<CopyCardFrame kind={null} className={styles.waiting}>
						<span className={styles.drum} aria-hidden="true">
							🥁
						</span>
						<h2 id={TITLE_ID.waiting} className={styles.waitTitle}>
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
					</CopyCardFrame>
				)}
			</div>
		</div>,
		document.body,
	);
}
