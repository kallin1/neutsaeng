import styles from "./Logo.module.css";

// "늦생" 로고(12/23 로고 시안의 '블록 + 점' 안). 모양은 그대로, 색은 글자색(currentColor)을 따른다.
// 시계 안은 바늘을 배경색으로 칠해야 해 배경마다 색을 맞춰야 하므로 고르지 않았다.
const PATH =
	"M24 0H74V46H216V84H24ZM0 97H182V135H0ZM198 95L238 88L245 126L205 133ZM24 148H216V186H156L230 260H164L120 214L76 260H10L84 186H24ZM310 0L358 0L406 116L353 116L334 66L315 116L262 116ZM414 0H452V40H466V0H506V122H466V78H452V122H414ZM318 193a67 67 0 1 1 134 0a67 67 0 1 1 -134 0ZM358 193a27 27 0 1 0 54 0a27 27 0 1 0 -54 0Z";

/** 높이는 부모가 className 의 font-size(1em)로 정한다(너비는 비율대로) */
export function Logo({ className = "" }: { className?: string }) {
	return (
		<svg role="img" aria-label="늦생" viewBox="-4 -4 514 268" className={`${styles.logo} ${className}`}>
			<path fill="currentColor" fillRule="evenodd" d={PATH} />
		</svg>
	);
}
