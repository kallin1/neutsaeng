import styles from "./Logo.module.css";

// "늦생" 로고(12/23 로고 시안의 추천안 '지각 질주'). 모양은 그대로, 색은 글자색(currentColor)을 따른다.
const PATH =
	"M24 0H74V46H216V84H24ZM-96 97H240V135H-96ZM-30 148H216V186H156L230 260H164L120 214L76 260H10L84 186H-30ZM310 0L358 0L406 116L353 116L334 66L315 116L262 116ZM414 0H452V40H466V0H506V122H466V78H452V122H414ZM318 193a67 67 0 1 1 134 0a67 67 0 1 1 -134 0ZM358 193a27 27 0 1 0 54 0a27 27 0 1 0 -54 0Z";

/** 높이는 부모가 className 으로 정한다(너비는 비율대로) */
export function Logo({ className = "" }: { className?: string }) {
	return (
		<svg role="img" aria-label="늦생" viewBox="-90 -4 634 268" className={`${styles.logo} ${className}`}>
			<path fill="currentColor" fillRule="evenodd" transform="translate(34 0) skewX(-10)" d={PATH} />
		</svg>
	);
}
