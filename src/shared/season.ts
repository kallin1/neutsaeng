/**
 * 시즌 성공 기준.
 * 참여한 날 중 하루만 빼고 다 하면 성공. 참여 1~2일이면 전부 해야 성공.
 */
export function isSeasonSuccess(successDays: number, joinedDays: number): boolean {
	if (joinedDays <= 0) return false;
	const allowedMisses = joinedDays <= 2 ? 0 : 1;
	return joinedDays - successDays <= allowedMisses;
}
