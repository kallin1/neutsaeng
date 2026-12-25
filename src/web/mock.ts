/**
 * 시안 예시 데이터(design/*.dc.html 값 그대로). 아직 서버와 연결하지 않은 짤 카드 미리보기(/card/meme)만 쓴다.
 */

/** 카드 미리보기의 목표와 참여 시작일(DAY 번호용) */
export const cardGoal = {
	text: "하루 30분 운동",
	startDate: "2026-12-22",
};

/** 짤 붙은 카드 두 장과 문자 화면 짤 두 장 */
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
	{
		kind: "roast",
		judgeDate: "2026-12-25",
		meme: { memeId: "chat-no-reply", top: "24시간째 연락 없네", bottom: "잘 살아" },
		text: "어제 러닝화가 보낸 마지막 문자예요.",
		note: null,
	},
	{
		kind: "roast",
		judgeDate: "2026-12-26",
		meme: { memeId: "chat-changed-mind", top: "운동 포기하겠습니다", bottom: "운동을 하겠습니다" },
		text: "1분 만의 은퇴 번복, 운동화도 놀랐어요.",
		note: null,
	},
] as const;
