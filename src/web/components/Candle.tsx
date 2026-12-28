import type { CSSProperties, ReactNode } from "react";
import type { FlameLevel } from "../flame.ts";
import styles from "./Candle.module.css";

/** SVG 표시 속성에는 var() 가 안 먹어서 style 로 칠한다 */
const fill = (color: string, opacity?: number): CSSProperties => ({ fill: color, fillOpacity: opacity });
const line = (color: string, width: number): CSSProperties => ({ stroke: color, strokeWidth: width, strokeLinecap: "round", fill: "none" });
const outlined = (color: string, width = 2.4): CSSProperties => ({ fill: color, stroke: "var(--ink)", strokeWidth: width });

const INK = "var(--ink)";
const MAIN = "var(--accent)";
const SUB = "var(--sub)";
const SMOKE = "var(--orange)";
const MUTED = "var(--text-muted)";
const CORE = "var(--flame-core)";

/**
 * 성공할수록 불꽃이 커지는 양초(시안 그대로, 얼굴 포함).
 * scale 은 같은 단계 안에서 불꽃만 키우는 배율(심지 끝 기준).
 * size: md 는 한 화면에 다 보여야 하는 홈, sm 은 베팅 카드 안.
 * pop 이 바뀔 때마다 한 번 튄다(체크 직후).
 */
export function Candle({ level, scale = 1, pop, size = "lg" }: { level: FlameLevel; scale?: number; pop: number; size?: "lg" | "md" | "sm" }) {
	const { sparks, face, flame } = PARTS[level];
	return (
		<div key={pop} className={`${styles.stage} ${size === "lg" ? "" : styles[size]} ${pop > 0 ? styles.pop : ""}`} aria-hidden="true">
			<svg className={styles.svg} viewBox="0 0 180 154" fill="none">
				{sparks}
				<rect x="44" y="132" width="92" height="10" rx="5" style={fill(INK)} />
				<rect x="64" y="74" width="52" height="59" rx="9" style={outlined(level === 4 ? "var(--accent-soft)" : "var(--candle)", 2.8)} />
				<path
					d="M64 84C64 78 69 72 75 72H105C111 72 116 78 116 84V86C116 90 110 91 108 87C106 83 102 92 97 92C92 92 90 83 84 83C78 83 76 90 71 90C67 90 64 87 64 84Z"
					style={outlined("var(--surface)")}
				/>
				<line x1="90" y1="72" x2="90" y2="62" style={line(level === 0 ? SMOKE : INK, 3)} />
				{face}
				<g transform={`translate(90 71) scale(${scale}) translate(-90 -71)`}>{flame}</g>
			</svg>
		</div>
	);
}

const PARTS: Record<FlameLevel, { sparks?: ReactNode; face: ReactNode; flame: ReactNode }> = {
	0: {
		flame: (
			<>
				<path className={styles.smoke1} d="M88 64 Q80 50 92 38 T86 18" style={line(SMOKE, 3)} />
				<path className={styles.smoke2} d="M96 62 Q104 48 92 36 T98 22" style={{ ...line(SMOKE, 2.5), opacity: 0.6 }} />
			</>
		),
		face: (
			<>
				<line x1="77" y1="100" x2="84" y2="100" style={line(MUTED, 2.6)} />
				<line x1="96" y1="100" x2="103" y2="100" style={line(MUTED, 2.6)} />
				<path d="M85 113 Q90 109 95 113" style={line(SMOKE, 2.5)} />
			</>
		),
	},
	1: {
		flame: (
			<g className={styles.sway}>
				<path d="M90 42 C90 42 101 55 101 62 C101 67.5 96 71 90 71 C84 71 79 67.5 79 62 C79 55 90 42 90 42Z" style={outlined(SUB)} />
				<ellipse cx="90" cy="64" rx="4" ry="5" style={fill(CORE)} />
			</g>
		),
		face: (
			<>
				<circle cx="81" cy="100" r="2.7" style={fill(INK)} />
				<circle cx="99" cy="100" r="2.7" style={fill(INK)} />
				<path d="M86 110 Q90 113 94 110" style={line(INK, 2.4)} />
			</>
		),
	},
	2: {
		flame: (
			<g className={styles.sway}>
				<path d="M90 28 C90 28 106 47 106 57 C106 65 98.8 71 90 71 C81.2 71 74 65 74 57 C74 47 90 28 90 28Z" style={outlined(SUB)} />
				<path d="M90 40 C90 40 99 53 99 60 C99 64.5 95 68 90 68 C85 68 81 64.5 81 60 C81 53 90 40 90 40Z" style={fill(MAIN)} />
				<ellipse cx="90" cy="62" rx="4" ry="5.5" style={fill(CORE)} />
			</g>
		),
		face: (
			<>
				<circle cx="81" cy="100" r="2.8" style={fill(INK)} />
				<circle cx="99" cy="100" r="2.8" style={fill(INK)} />
				<path d="M84 109 Q90 115 96 109" style={line(INK, 2.5)} />
				<ellipse cx="73" cy="106" rx="4" ry="2.2" style={fill(SUB, 0.55)} />
				<ellipse cx="107" cy="106" rx="4" ry="2.2" style={fill(SUB, 0.55)} />
			</>
		),
	},
	3: {
		sparks: (
			<>
				<circle cx="52" cy="48" r="3.5" style={fill(MAIN)} />
				<circle cx="128" cy="42" r="3" style={fill(SUB)} />
			</>
		),
		flame: (
			<g className={styles.blaze}>
				<path d="M90 16 C90 16 111 41 111 54 C111 65 101.5 72 90 72 C78.5 72 69 65 69 54 C69 41 90 16 90 16Z" style={outlined(MAIN, 2.5)} />
				<path d="M90 32 C90 32 102 47 102 56 C102 62.5 96.6 67 90 67 C83.4 67 78 62.5 78 56 C78 47 90 32 90 32Z" style={fill(SUB)} />
				<ellipse cx="90" cy="59" rx="5" ry="6.5" style={fill(CORE)} />
			</g>
		),
		face: (
			<>
				<path d="M76 101 Q81 95 86 101" style={line(INK, 2.6)} />
				<path d="M94 101 Q99 95 104 101" style={line(INK, 2.6)} />
				<path d="M84 109 Q90 116 96 109" style={line(INK, 2.6)} />
				<ellipse cx="72" cy="107" rx="4.5" ry="2.4" style={fill(MAIN, 0.35)} />
				<ellipse cx="108" cy="107" rx="4.5" ry="2.4" style={fill(MAIN, 0.35)} />
			</>
		),
	},
	4: {
		sparks: (
			<>
				<path d="M44 36L46.5 42L52.5 44.5L46.5 47L44 53L41.5 47L35.5 44.5L41.5 42L44 36Z" style={fill(MAIN)} />
				<path d="M136 32L138 37L143 39L138 41L136 46L134 41L129 39L134 37L136 32Z" style={fill(SUB)} />
				<circle className={styles.ember1} cx="50" cy="66" r="3.5" style={fill(SUB)} />
				<circle className={styles.ember2} cx="131" cy="64" r="3.5" style={fill(MAIN)} />
			</>
		),
		flame: (
			<>
				<ellipse className={styles.glow} cx="90" cy="46" rx="42" ry="38" style={fill(MAIN, 0.16)} />
				<path className={styles.sideLeft} d="M70 28C70 28 83 46 83 57C83 66 77 71 70 71C61 71 55 65 55 57C55 48 66 42 70 28Z" style={outlined(MAIN, 2.5)} />
				<path className={styles.sideRight} d="M110 28C110 28 97 46 97 57C97 66 103 71 110 71C119 71 125 65 125 57C125 48 114 42 110 28Z" style={outlined(MAIN, 2.5)} />
				<g className={styles.blaze}>
					<path d="M90 6 C90 6 115 36 115 52 C115 65 103.8 72 90 72 C76.2 72 65 65 65 52 C65 36 90 6 90 6Z" style={outlined(MAIN, 2.5)} />
					<path d="M90 24 C90 24 106 43 106 54 C106 62 98.8 68 90 68 C81.2 68 74 62 74 54 C74 43 90 24 90 24Z" style={fill(SUB)} />
					<ellipse cx="90" cy="57" rx="6" ry="8" style={fill("var(--white)")} />
				</g>
			</>
		),
		face: (
			<>
				<path d="M76 101 Q81 94 86 101" style={line(INK, 2.8)} />
				<path d="M94 101 Q99 94 104 101" style={line(INK, 2.8)} />
				<path d="M82 108 C82 116 98 116 98 108 Z" style={outlined(MAIN, 2.2)} />
				<ellipse cx="71" cy="107" rx="5" ry="2.6" style={fill(MAIN, 0.4)} />
				<ellipse cx="109" cy="107" rx="5" ry="2.6" style={fill(MAIN, 0.4)} />
			</>
		),
	},
};
