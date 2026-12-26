/**
 * 시안 예시 데이터(design/*.dc.html 값 그대로). 아직 서버와 연결하지 않은 짤 카드 미리보기(/card/meme)만 쓴다.
 */

/** 카드 미리보기의 목표와 참여 시작일(DAY 번호용) */
export const cardGoal = {
	text: "하루 30분 운동",
	startDate: "2026-12-22",
};

/** 칭찬 문자 짤 다섯 장, 돌려까기 문자 짤 두 장 */
export const memeCards = [
	{
		kind: "praise",
		judgeDate: "2026-12-26",
		meme: { memeId: "praise-cry", top: "3바퀴나 뛰었다고?", bottom: "어차피 오늘 울려고 했음" },
		text: "공원 벤치가 눈물을 들켰어요.",
		note: "공원 3바퀴 뛰고 옴",
	},
	{
		kind: "praise",
		judgeDate: "2026-12-27",
		meme: { memeId: "praise-stay", top: "덤벨 그만두겠습니다", bottom: "평생 모시겠습니다" },
		text: "스쿼트 100개를 보고 1분 만에 사표를 찢었대요.",
		note: "스쿼트 100개 성공",
	},
	{
		kind: "praise",
		judgeDate: "2026-12-28",
		meme: { memeId: "praise-touching", top: "“겨우 30분”", bottom: "← 이 부분 진짜 감동" },
		text: "겸손까지 챙겨서 소파가 할 말을 잃었어요.",
		note: "퇴근하고 겨우 30분 채움",
	},
	{
		kind: "praise",
		judgeDate: "2026-12-29",
		meme: { memeId: "praise-flip", top: "비 와서 쉴 줄 알았는데", bottom: "거실을 뒤집어 놓으셨다" },
		text: "요가 매트가 아직도 어지럽대요.",
		note: "비 와서 집에서 홈트",
	},
	{
		kind: "praise",
		judgeDate: "2026-12-30",
		meme: { memeId: "praise-applause", top: "객관적인 평가는 됐고", bottom: "무조건 박수갈채" },
		text: "심사위원이 채점표를 찢고 일어났어요.",
		note: "러닝머신 5km",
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
