export type BetPick = "success" | "fail";

/** POST /api/bets 응답의 베팅 */
export interface BetView {
	pick: BetPick;
	/** 마지막으로 걸거나 바꾼 시각(epoch ms) */
	updatedAt: number;
}

/** POST /api/bets 응답 */
export interface PlacedBet {
	bet: BetView;
	/** 저장한 뒤 지금 목표에 건 베팅 수(그 사이 다른 사람의 베팅 포함) */
	betCounts: Record<BetPick, number>;
}

/** GET /api/bets/mine 응답 */
export interface BetsOnMe {
	/** 지금 목표에 건 베팅 수 */
	counts: Record<BetPick, number>;
	/** 지금 목표에 건 베팅부터 최근에 걸거나 바꾼 순 */
	bets: BetOnMe[];
}

export interface BetOnMe {
	/** 건 사람이 탈퇴했으면 null */
	name: string | null;
	pick: BetPick;
	/** 고치기 전 목표에 건 베팅('목표 바뀜'), 적중 계산에서 뺀다 */
	goalChanged: boolean;
}
