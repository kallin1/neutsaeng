import type { Phase } from "../phase.ts";
import styles from "./Candle.module.css";

const FLOOR = 124;
const MIN_BODY = 14;
const MAX_BODY = 70;

/**
 * 남은 날만큼 타 들어가는 양초. 얼굴은 넣지 않는다(캐릭터 없음).
 * wax: 몸통이 남은 비율(0~1). shake 가 바뀔 때마다 한 번 흔들린다(체크 직후).
 */
export function Candle({ phase, wax, shake }: { phase: Phase; wax: number; shake: number }) {
	return (
		<div className={styles.stage} aria-hidden="true">
			<svg key={shake} className={`${styles.svg} ${shake > 0 ? styles.wiggle : ""}`} viewBox="0 0 140 140" fill="none">
				{phase === "closed" ? <BurntOut /> : <Lit wax={wax} big={phase === "last"} />}
			</svg>
		</div>
	);
}

function Lit({ wax, big }: { wax: number; big: boolean }) {
	const body = Math.round(MIN_BODY + (MAX_BODY - MIN_BODY) * wax);
	const top = FLOOR - body;
	const wickTop = top - 10;
	// 끝물엔 불꽃이 커진다
	const fh = big ? 34 : 28;
	const fw = big ? 15 : 12;
	const flame = `M70 ${wickTop - fh} C${70 + fw} ${wickTop - fh + 14}, ${70 + fw} ${wickTop + 2}, 70 ${wickTop + 2} C${70 - fw} ${wickTop + 2}, ${70 - fw} ${wickTop - fh + 14}, 70 ${wickTop - fh}Z`;
	const core = `M70 ${wickTop - fh / 2} C74 ${wickTop - fh / 2 + 6}, 74 ${wickTop - 1}, 70 ${wickTop - 1} C66 ${wickTop - 1}, 66 ${wickTop - fh / 2 + 6}, 70 ${wickTop - fh / 2}Z`;
	return (
		<>
			<rect x="40" y={FLOOR} width="60" height="8" rx="4" className={styles.ink} />
			<rect x="48" y={top} width="44" height={body + 2} rx="6" className={styles.wax} strokeWidth="3" />
			{body > 24 && (
				<path d={`M48 ${top + 10} C56 ${top + 18}, 64 ${top + 4}, 72 ${top + 14} C80 ${top + 22}, 86 ${top + 6}, 92 ${top + 12}`} className={styles.line} strokeWidth="2.5" strokeLinecap="round" />
			)}
			<line x1="70" y1={top} x2="70" y2={wickTop} className={styles.line} strokeWidth="3" strokeLinecap="round" />
			<g className={styles.flame} style={{ transformOrigin: `70px ${wickTop}px` }}>
				<path d={flame} className={styles.fire} strokeWidth="2.5" />
				<path d={core} className={styles.core} />
			</g>
		</>
	);
}

function BurntOut() {
	return (
		<>
			<rect x="34" y={FLOOR} width="72" height="8" rx="4" className={styles.ink} />
			<path d="M40 124 C44 114, 52 112, 70 112 C88 112, 96 114, 100 124 Z" className={styles.wax} strokeWidth="3" />
			<path d="M70 112 Q64 96 72 86 T68 62" className={styles.smoke} strokeWidth="2.5" strokeLinecap="round" strokeDasharray="4 4" />
		</>
	);
}
