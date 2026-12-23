/**
 * 시안 예시 데이터(design/*.dc.html 값 그대로). 아직 서버와 연결하지 않은 카드 미리보기(/card/day, /card/meme)만 쓴다.
 * TODO: 오늘 카드를 실제 데이터로 연결하면 지운다.
 */
import type { DayResult } from "./board.ts";

/** 카드 미리보기의 목표·기록(12/24 기준) */
export const cardGoal = {
	text: "하루 30분 운동",
	startDate: "2026-12-22",
	results: { "2026-12-22": "success", "2026-12-23": "fail" } satisfies Record<string, DayResult>,
};

/** 완료 후 보이는 칭찬(AI 대신 고정 문구) */
export const todayPraise = "30분을 해냈다고요? 2026년이 당신을 놓아주기 싫어서 울고 있어요.";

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
