import { useEffect, useImperativeHandle, useRef, useState, type CSSProperties, type ReactNode, type Ref } from "react";
import { createPortal } from "react-dom";
import { fireConfetti, preloadConfetti } from "../confetti.ts";
import { isSoundOn, playRevealSound, preloadRevealSound, setSoundOn } from "../sound.ts";
import { useStopReveal } from "../useStopReveal.ts";
import { CLAP_RAIN_MS, ClapRain } from "./ClapRain.tsx";
import type { CopyKind } from "./CopyCard.tsx";
import styles from "./RevealCard.module.css";

type Props = {
	kind: CopyKind;
	/** 문구가 도착했는지. 전에는 "도착 중…"으로 두고 누를 수 없다 */
	ready: boolean;
	revealed: boolean;
	/** 닫힌 카드를 처음 눌렀을 때. 열린 상태 저장은 부르는 쪽이 한다 */
	onReveal: () => void;
	/** 열린 면 */
	children: ReactNode;
	/** false 면 다시 보기와 소리 줄을 그리지 않는다. 넘기는 패널처럼 줄을 카드 밖에 하나만 둘 때 RevealControls 와 ref 로 쓴다 */
	controls?: boolean;
	/** 부모 높이를 채운다(넘기는 패널에서 카드 높이를 맞춘다) */
	fill?: boolean;
	/** 닫힌 면 제목의 id. 팝업이 자기 이름으로 가리킨다 */
	labelId?: string;
	ref?: Ref<RevealCardHandle>;
	onOpenChange?: (open: boolean) => void;
};

export type RevealCardHandle = { closeAgain: () => void };

/** 카드 가장자리에 반짝이는 별 */
type Sparkle = { x: number; y: number; size: number; color: string; delay: number };
/** 움직임 줄이기에서 컨페티·박수 대신 제자리에 잠깐 보이는 조각. clap 이면 박수 이모지, 아니면 종이 */
type StillPiece = { left: number; top: number; rot: number; dur: number; delay: number; color: string; clap: boolean };
/** effect: 움직임 줄이기용 제자리 조각, claps: 돌려까기 박수가 날아가는 중 */
type Burst = { id: number; sparkles: Sparkle[]; effect: StillPiece[]; claps: boolean };

const LABEL: Record<CopyKind, string> = { praise: "칭찬 도착", roast: "돌려까기 도착" };
/** 돌려까기는 축하가 아니라서 이름을 달리한다 */
const REPLAY: Record<CopyKind, string> = { praise: "다시 축하받기", roast: "다시 보기" };
const SPARKLES = 10;
const SPARKLE_COLORS = ["var(--accent)", "var(--pink)", "var(--sub)"];
const EDGE_BAND_PX = 16;
const STILL_PAPERS = 50;
const STILL_CLAPS = 12;
const PAPER_COLORS = ["var(--accent)", "var(--pink)", "var(--orange)", "var(--sub)"];
/** 가장 늦은 제자리 조각(지연 500ms + 1.8초)이 사라진 뒤 지운다 */
const STILL_LIFETIME_MS = 2500;
/** 뒤집기가 반쯤 지나 앞면이 보일 때 효과를 낸다 */
const REVEAL_EFFECT_DELAY_MS = 200;

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** 닫힌 채 흔들리다가 누르면 뒤집혀 열리는 칭찬·돌려까기 카드. 다시 보기를 누르면 닫힌 카드로 돌아간다 */
export function RevealCard({ kind, ready, revealed, onReveal, children, controls = true, fill = false, labelId, ref, onOpenChange }: Props) {
	const rootRef = useRef<HTMLDivElement>(null);
	const backRef = useRef<HTMLDivElement>(null);
	const frontRef = useRef<HTMLButtonElement>(null);
	const openedHere = useRef(false);
	const closedHere = useRef(false);
	// 다시 보기로 닫은 것. 기기에 저장한 열린 상태는 그대로 둬서 새로고침하면 열린 채로 나온다
	const [closedAgain, setClosedAgain] = useState(false);
	const [burst, setBurst] = useState<Burst | null>(null);
	const open = revealed && !closedAgain;

	useImperativeHandle(ref, () => ({ closeAgain }), []);

	useEffect(() => {
		onOpenChange?.(open);
	}, [open, onOpenChange]);

	useStopReveal(() => setBurst(null));

	function playEffect() {
		const root = rootRef.current;
		if (!root) return;
		const { width, height } = root.getBoundingClientRect();
		const praise = kind === "praise";
		const reduced = prefersReducedMotion();
		setBurst((b) => ({
			id: (b?.id ?? 0) + 1,
			sparkles: praise ? edgeSparkles(width, height) : [],
			effect: !reduced ? [] : praise ? stillPapers() : stillClaps(),
			claps: !praise && !reduced,
		}));
		if (reduced) return;
		if (praise) void fireConfetti(REVEAL_EFFECT_DELAY_MS);
		root.animate(praise ? POP : THUD, { duration: praise ? 360 : 420, delay: REVEAL_EFFECT_DELAY_MS, easing: "ease-out" });
	}

	// 앞뒤가 바뀌면 숨겨지는 쪽(inert)이 포커스를 잃으므로 보이는 쪽으로 옮긴다
	useEffect(() => {
		if (open && openedHere.current) {
			openedHere.current = false;
			backRef.current?.focus({ preventScroll: true });
			playEffect();
		}
		if (!open && closedHere.current) {
			closedHere.current = false;
			frontRef.current?.focus({ preventScroll: true });
		}
	}, [open]);

	useEffect(() => {
		if (!ready || open) return;
		preloadRevealSound(kind);
		if (kind === "praise") preloadConfetti();
	}, [kind, ready, open]);

	useEffect(() => {
		if (!burst || (burst.effect.length === 0 && !burst.claps)) return;
		const lifetime = burst.claps ? CLAP_RAIN_MS : STILL_LIFETIME_MS;
		const timer = window.setTimeout(() => setBurst((b) => b && { ...b, effect: [], claps: false }), lifetime);
		return () => window.clearTimeout(timer);
	}, [burst]);

	function reveal() {
		openedHere.current = true;
		playRevealSound(kind);
		if (closedAgain) setClosedAgain(false);
		else onReveal();
	}

	function closeAgain() {
		closedHere.current = true;
		setClosedAgain(true);
	}

	const className = [
		styles.root,
		fill ? styles.fillRoot : "",
		styles[kind],
		open ? styles.open : "",
		ready && !open ? styles.shaking : "",
		// 같은 애니메이션을 다시 시작하려면 이름이 바뀌어야 해서 둘을 번갈아 쓴다
		burst && kind === "roast" ? (burst.id % 2 ? styles.stampFlashA : styles.stampFlashB) : "",
	].join(" ");
	return (
		<div className={`${styles.wrap} ${fill ? styles.fill : ""}`}>
			<div ref={rootRef} className={className}>
				<div className={styles.flipper}>
					<div ref={backRef} className={`${styles.face} ${styles.back}`} tabIndex={-1} inert={!open} aria-hidden={!open}>
						{children}
					</div>
					<button ref={frontRef} type="button" className={`${styles.face} ${styles.front}`} onClick={reveal} disabled={!ready} inert={open}>
						<span id={labelId} className={styles.label}>{LABEL[kind]}</span>
						<span className={styles.hint}>{ready ? "눌러서 열기" : "도착 중…"}</span>
					</button>
				</div>
				{burst && burst.sparkles.length > 0 && (
					<div key={burst.id} className={styles.burst} aria-hidden="true">
						{burst.sparkles.map((s, i) => (
							<span
								key={i}
								className={styles.star}
								style={
									{
										"--x": `${s.x}px`,
										"--y": `${s.y}px`,
										"--size": `${s.size}px`,
										"--color": s.color,
										"--delay": `${s.delay}ms`,
									} as CSSProperties
								}
							/>
						))}
					</div>
				)}
			</div>
			{controls && <RevealControls kind={kind} canReplay={open} onReplay={closeAgain} />}
			{burst &&
				burst.effect.length > 0 &&
				createPortal(
					<div key={burst.id} className={styles.stillLayer} aria-hidden="true">
						{burst.effect.map((p, i) => (
							<span
								key={i}
								className={p.clap ? styles.clap : styles.paper}
								style={
									{
										"--left": `${p.left}%`,
										"--top": `${p.top}%`,
										"--rot": `${p.rot}deg`,
										"--dur": `${p.dur}ms`,
										"--delay": `${p.delay}ms`,
										"--color": p.color,
									} as CSSProperties
								}
							>
								{p.clap && "👏"}
							</span>
						))}
					</div>,
					document.body,
				)}
			{burst?.claps && createPortal(<ClapRain key={burst.id} delay={REVEAL_EFFECT_DELAY_MS} />, document.body)}
		</div>
	);
}

/**
 * 카드 아래 줄: 왼쪽 다시 보기(열렸을 때만), 오른쪽 소리 끄기, 가운데는 넘기는 패널의 위치 점 자리.
 * 열기 전에도 자리를 잡아 두어 열 때 아래 내용이 밀리지 않게 한다
 */
export function RevealControls({ kind, canReplay, onReplay, center }: { kind: CopyKind; canReplay: boolean; onReplay: () => void; center?: ReactNode }) {
	const [soundOn, setSoundOnState] = useState(() => isSoundOn());

	function toggleSound() {
		setSoundOn(!soundOn);
		setSoundOnState(!soundOn);
	}

	return (
		<div className={styles.controls}>
			<div>
				<button type="button" className={styles.replay} onClick={onReplay} hidden={!canReplay}>
					{REPLAY[kind]}
				</button>
			</div>
			{center ?? <div />}
			<button type="button" className={styles.sound} onClick={toggleSound} aria-label="소리 끄기" aria-pressed={!soundOn}>
				<SpeakerIcon on={soundOn} />
			</button>
		</div>
	);
}

/** 스피커, 켜짐이면 음파·꺼짐이면 X */
function SpeakerIcon({ on }: { on: boolean }) {
	return (
		<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
			<path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
			{on ? <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" /> : <path d="M17 9l5 6M22 9l-5 6" />}
		</svg>
	);
}

const pick = <T,>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)] as T;
/** -1 ~ 1 */
const spread = () => Math.random() * 2 - 1;

/** 카드 테두리 둘레를 따라 무작위 자리를 고르고, 테두리 안팎 띠 안으로 흩는다 */
function edgeSparkles(width: number, height: number): Sparkle[] {
	return Array.from({ length: SPARKLES }, () => {
		const t = Math.random() * 2 * (width + height);
		const off = spread() * EDGE_BAND_PX;
		const [x, y] =
			t < width
				? [t, off]
				: t < width + height
					? [width + off, t - width]
					: t < 2 * width + height
						? [2 * width + height - t, height + off]
						: [off, 2 * (width + height) - t];
		return {
			x,
			y,
			size: 10 + Math.random() * 10,
			color: pick(SPARKLE_COLORS),
			delay: REVEAL_EFFECT_DELAY_MS + Math.random() * 300,
		};
	});
}

function stillPapers(): StillPiece[] {
	return Array.from({ length: STILL_PAPERS }, () => ({
		left: Math.random() * 100,
		top: Math.random() * 90,
		rot: spread() * 720,
		dur: 1200 + Math.random() * 600,
		delay: REVEAL_EFFECT_DELAY_MS + Math.random() * 300,
		color: pick(PAPER_COLORS),
		clap: false,
	}));
}

/** 박수는 화면 아래쪽에만 둔다 */
function stillClaps(): StillPiece[] {
	return Array.from({ length: STILL_CLAPS }, () => ({
		left: 5 + Math.random() * 85,
		top: 55 + Math.random() * 35,
		rot: spread() * 25,
		dur: 1200 + Math.random() * 600,
		delay: REVEAL_EFFECT_DELAY_MS + Math.random() * 300,
		color: "",
		clap: true,
	}));
}

const POP: Keyframe[] = [{ transform: "scale(1)" }, { transform: "scale(1.04)" }, { transform: "scale(1)" }];

const THUD: Keyframe[] = [
	{ transform: "translateY(0)" },
	{ transform: "translateY(8px) rotate(-1.5deg)" },
	{ transform: "translateY(-3px) rotate(1deg)" },
	{ transform: "translateY(0)" },
];
