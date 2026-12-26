/** 시즌 판정과 베팅의 기준: 참여한 날의 50% 이상 */
export function isSeasonSuccess(successDays: number, joinedDays: number): boolean {
	return joinedDays > 0 && successDays * 2 >= joinedDays;
}

/** 50% 이상이 되는 가장 적은 날 수 */
export function seasonPassDays(joinedDays: number): number {
	return Math.ceil(joinedDays / 2);
}
