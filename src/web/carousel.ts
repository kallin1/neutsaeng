/**
 * 넘기는 패널을 마우스로 끌어 넘길 때의 계산. 터치는 브라우저 스크롤에 맡긴다.
 */

/** 이만큼 넘게 움직여야 끌기로 본다(그 전에 떼면 카드 누르기) */
export const DRAG_START_PX = 5;
/** 카드 너비의 이만큼 넘게 끌면 끈 방향으로 한 장 넘긴다 */
const FLIP_RATIO = 0.15;

/** 끌기를 마쳤을 때 멈출 카드. dx 는 왼쪽으로 끌면 음수(다음 카드) */
export function dragTargetIndex(input: { startIndex: number; dx: number; width: number; count: number }): number {
	const { startIndex, dx, width, count } = input;
	const step = Math.abs(dx) > width * FLIP_RATIO ? (dx < 0 ? 1 : -1) : 0;
	return Math.min(Math.max(startIndex + step, 0), count - 1);
}
