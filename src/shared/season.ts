/** 시즌 판정과 베팅의 기준 비율(분자, 분모): 참여한 날의 2/3 이상 */
export const PASS_RATIO = { num: 2, den: 3 } as const;

export function isSeasonSuccess(successDays: number, joinedDays: number): boolean {
	return joinedDays > 0 && successDays * PASS_RATIO.den >= joinedDays * PASS_RATIO.num;
}

/** 기준 이상이 되는 가장 적은 날 수 */
export function seasonPassDays(joinedDays: number): number {
	return Math.ceil((joinedDays * PASS_RATIO.num) / PASS_RATIO.den);
}
