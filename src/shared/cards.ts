import type { StoredCopyView } from "./home.ts";

/** 받은 카드 한 장(copies 행). 칭찬이면 그날 한 줄 기록 */
export interface CardView {
	judgeDate: string;
	copy: StoredCopyView;
	note: string | null;
	/** 어느 기기에서든 눌러 열었는지 */
	opened: boolean;
}

/** GET /api/cards 응답. 저장된 카드만 읽고 AI 는 부르지 않는다 */
export interface CardsView {
	/** 서버 시각 기준 오늘 판정일 */
	today: string;
	/** 참여 시작일(목표가 없으면 null). 이보다 앞선 카드는 목표를 고치기 전에 받은 것 */
	startDate: string | null;
	/** 지금 목표 문구(목표가 없으면 null) */
	goalText: string | null;
	/** 최근 판정일부터 */
	cards: CardView[];
	/** 어제 실패했는데 돌려까기가 아직 없으면 그 판정일(화면이 POST /api/copy 로 받는다) */
	pendingRoast: string | null;
}
