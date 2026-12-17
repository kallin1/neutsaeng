/**
 * 예시 데이터. 백엔드 연동 전까지 화면은 여기 값만 쓴다. 값은 design/*.dc.html 시안 그대로.
 * 날짜 계산은 하지 않는다 — 시각은 고정값으로 두고, 판정일·남은 날은 src/shared/day.ts 로 구한다.
 */

/** 출시일(시안 기준). 실제 출시일은 아직 미정. */
export const RELEASE_DATE = "2026-12-22";

/** 출시 당일의 한 시각(KST) — 랜딩의 "2026년 남은 N일" 계산용 */
export const RELEASE_AT = new Date("2026-12-22T12:00:00+09:00");

export const me = {
	name: "지훈",
	goal: "하루 30분 운동",
};

/** 목표 등록 화면의 추천 칩 */
export const goalChips = [
	"하루 30분 운동",
	"책 20쪽 읽기",
	"물 2리터 마시기",
	"포트폴리오 1페이지",
	"새벽 1시 전에 자기",
] as const;

/** 목표 고치기 화면 */
export const editGoal = {
	/** 입력창에 들어 있는 예시 값(시안 그대로) */
	draft: "하루 40분 운동",
	/** 이미 나한테 건 친구 수 */
	bettorCount: 8,
};
