/**
 * 예시 데이터. 백엔드 연동 전까지 화면은 여기 값만 쓴다. 값은 design/*.dc.html 시안 그대로.
 * 날짜 계산은 하지 않는다 — 시각은 고정값으로 두고, 판정일·남은 날은 src/shared/day.ts 로 구한다.
 */
import type { DayResult } from "./board.ts";

/** 출시일(시안 기준). 실제 출시일은 아직 미정. */
export const RELEASE_DATE = "2026-12-22";

/** 출시 당일의 한 시각(KST) — 랜딩의 "2026년 남은 N일" 계산용 */
export const RELEASE_AT = new Date("2026-12-22T12:00:00+09:00");

export const me = {
	name: "지훈",
	goal: "하루 30분 운동",
	/** 나한테 건 친구 수 */
	bettorCount: 8,
	friendCount: 4,
	loginProvider: "kakao" as const,
	/** 가입한 판정일 */
	joinedDate: "2026-12-14",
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
	bettorCount: me.bettorCount,
};

/** 홈 예시 상황. normal = Home 시안, late = HomeLate 시안(12/29 시작, 밤 12시 이후). */
export interface HomeScenario {
	/** 화면이 보여주는 "지금"(KST). 이 시각부터 실제로 시간이 흐른다. */
	now: Date;
	/** 내 목표 시작 판정일 */
	startDate: string;
	/** 지난 판정일 결과 */
	results: Readonly<Record<string, DayResult>>;
	/** 어제 받은 돌려까기(없으면 칸을 숨긴다) */
	yesterdayRoast?: string;
	/** "나한테 건 베팅" 링크를 보여줄지 */
	showBets: boolean;
}

export type HomeScenarioId = "normal" | "late";

export const homeScenarios: Record<HomeScenarioId, HomeScenario> = {
	normal: {
		now: new Date("2026-12-24T20:38:52+09:00"), // 마감까지 07:21:08 (시안 값 유지)
		startDate: "2026-12-22",
		results: { "2026-12-22": "success", "2026-12-23": "fail" },
		yesterdayRoast: "어제 하루를 온전히 휴식에 바친 그 결단력, 존경합니다.",
		showBets: true,
	},
	late: {
		now: new Date("2026-12-31T02:47:52+09:00"), // 판정일 12/30, 마감까지 01:12:08 (시안 값 유지)
		startDate: "2026-12-29",
		results: { "2026-12-29": "success" },
		showBets: false,
	},
};

/** 완료 후 보이는 칭찬(AI 대신 고정 문구) */
export const todayPraise = "30분을 해냈다고요? 2026년이 당신을 놓아주기 싫어서 울고 있어요.";

/** 돌려까기 도착 화면 — 어제(12/23) 실패 */
export const roast = {
	judgeDate: "2026-12-23",
	text: "어제 하루를 온전히 휴식에 바친 그 결단력, 존경합니다.",
	meme: { top: "오늘 운동", bottom: "마음속으로 함" },
	note: null as string | null,
};

/** Day 공유 카드 — 12/24 완료 */
export const dayCard = {
	judgeDate: "2026-12-24",
	text: todayPraise,
	note: "공원 3바퀴 뛰고 옴",
};

/** 짤 붙은 카드 두 장 */
export const memeCards = [
	{
		kind: "praise",
		judgeDate: "2026-12-24",
		meme: { top: "30분 운동 했다고?", bottom: "이 사람 국가대표 아님?" },
		text: "솔직히 오늘 당신 보고 운동이 감동받았대요.",
		note: "공원 3바퀴 뛰고 옴",
	},
	{
		kind: "roast",
		judgeDate: "2026-12-23",
		meme: { top: "오늘 운동", bottom: "마음속으로 함" },
		text: "어제 하루를 온전히 휴식에 바친 그 결단력, 존경합니다.",
		note: null,
	},
] as const;

/** 결과 카드(1/1) — 시즌 10일 기록 */
export const seasonResult = {
	days: [
		{ date: "2026-12-22", result: "success", note: "동네 한 바퀴 30분 걷기" },
		{ date: "2026-12-23", result: "fail", note: null },
		{ date: "2026-12-24", result: "success", note: "공원 3바퀴 뛰고 옴" },
		{ date: "2026-12-25", result: "success", note: "홈트 영상 따라 하다 2번 쉼" },
		{ date: "2026-12-26", result: "success", note: "퇴근길에 한 정거장 걸어옴" },
		{ date: "2026-12-27", result: "fail", note: null },
		{ date: "2026-12-28", result: "success", note: "크리스마스인데 나감" },
		{ date: "2026-12-29", result: "success", note: "눈 와서 실내 자전거" },
		{ date: "2026-12-30", result: "success", note: "계단으로만 다님" },
		{ date: "2026-12-31", result: "success", note: "마지막 날이라 40분 채움" },
	] satisfies { date: string; result: DayResult; note: string | null }[],
	closing: "두 번 빠진 건 못 본 척할게요. 이번만.",
	/** 성공에 걸어서 맞힌 친구 수 */
	correctBettors: 5,
};

/** 친구 목록(화면 기준일 12/24). 진행 칸은 startDate·results·todayDone 으로 만든다. */
export interface Friend {
	id: string;
	name: string;
	goal: string;
	startDate: string;
	results: Readonly<Record<string, DayResult>>;
	todayDone: boolean;
	/** 이름 옆 상태 칩 */
	chip: { label: string; tone: "white" | "pink" | "orange" };
	/** 내가 이 친구에게 건 베팅(없으면 "목표 보기") */
	myBet: "success" | "fail" | null;
}

/** 친구 화면이 보여주는 판정일 */
export const FRIENDS_TODAY = "2026-12-24";

export const friends: Friend[] = [
	{
		id: "1",
		name: "민지",
		goal: "매일 영어 단어 30개",
		startDate: "2026-12-23",
		results: { "2026-12-23": "success" },
		todayDone: false,
		chip: { label: "오늘 아직", tone: "white" },
		myBet: "success",
	},
	{
		id: "2",
		name: "수현",
		goal: "책 20쪽 읽기",
		startDate: "2026-12-22",
		results: { "2026-12-22": "success", "2026-12-23": "fail" },
		todayDone: true,
		chip: { label: "오늘 완료", tone: "pink" },
		myBet: null,
	},
	{
		id: "3",
		name: "태오",
		goal: "물 2리터 마시기",
		startDate: "2026-12-22",
		results: { "2026-12-22": "fail", "2026-12-23": "fail" },
		todayDone: false,
		chip: { label: "오늘 아직", tone: "white" },
		myBet: "fail",
	},
	{
		id: "4",
		name: "하은",
		goal: "새벽 1시 전에 자기",
		startDate: "2026-12-22",
		results: { "2026-12-22": "success", "2026-12-23": "fail" },
		todayDone: false,
		chip: { label: "어제 실패", tone: "orange" },
		myBet: null,
	},
];

/** 친구 목표 공유 페이지(/s/:id). open = Bet 시안(12/23), closed = ShareClosed 시안(12/28). */
export type ShareStateId = "open" | "closed";

export const shareScenarios: Record<
	ShareStateId,
	{ now: Date; startDate: string; results: Readonly<Record<string, DayResult>>; todayDone: boolean }
> = {
	open: {
		now: new Date("2026-12-23T15:00:00+09:00"),
		startDate: "2026-12-23",
		results: {},
		todayDone: false,
	},
	closed: {
		now: new Date("2026-12-28T15:00:00+09:00"),
		startDate: "2026-12-23",
		results: {
			"2026-12-23": "success",
			"2026-12-24": "success",
			"2026-12-25": "fail",
			"2026-12-26": "success",
			"2026-12-27": "success",
		},
		todayDone: false,
	},
};

/** 공유 페이지 베팅 — 확정 후 보이는 비율, 마감 후 집계, 마감 안내(참여 일수의 절반째 날 판정 전까지) */
export const shareBet = {
	afterLockPercent: { success: 62, fail: 38 },
	closedCounts: { success: 8, fail: 5 },
	deadlineNote: "한 번만 걸 수 있어요 · 12/27 새벽 4시 마감",
};

/** 나한테 건 베팅 */
export const myBets = {
	list: [
		{ name: "수현", bet: "success", cheered: true },
		{ name: "태오", bet: "fail", cheered: false },
		{ name: "민지", bet: "success", cheered: true },
		{ name: "하은", bet: "fail", cheered: false },
	] as const,
	/** 목록에 안 보이는 나머지 */
	moreCount: 4,
	counts: { success: 5, fail: 3 },
	/** 마감 안내(참여 일수의 절반째 날 판정 전까지) */
	closedNote: "내 5일째 판정(12/27 새벽 4시)까지만 걸 수 있었어요.",
};
