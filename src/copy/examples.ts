import type { ChatMemeId } from "./chatMemes.ts";
import type { PraiseMemeId } from "./praiseMemes.ts";
import type { CopyKind, CopyTone } from "./types.ts";

export interface ToneExample {
	/** 목표와 상황(모델이 재료를 어떻게 살리는지 보여 준다) */
	from: string;
	text: string;
	/** 문자 화면 짤의 말풍선(tone chat) */
	chat?: { memeId: ChatMemeId | PraiseMemeId; top: string; bottom: string };
}

/** 프롬프트에 넣을 말투별 예시. 목표·기록이 문구에 어떻게 녹는지 보이도록 재료와 짝으로 둔다. 한쪽에서만 쓰는 말투는 다른 쪽이 비어 있다. */
export const TONE_EXAMPLES: Record<CopyTone, Record<CopyKind, readonly ToneExample[]>> = {
	hype: {
		praise: [
			{ from: "목표 러닝, 기록 '공원 3바퀴'", text: "공원이 당신을 피해 다니겠네요. 3바퀴라니." },
			{ from: "목표 물 2리터 마시기", text: "정수기가 오늘 연차 쓰고 싶대요. 당신 때문에." },
			{ from: "목표 책 10쪽 읽기, 기록 '겨우 10쪽'", text: "겨우 10쪽이요? 방금 도서관이 기립했는데요." },
			{ from: "목표 방 청소", text: "먼지들이 단체로 이삿짐 싸는 중이래요. 살 데가 없다고." },
			{ from: "목표 영어 단어 30개, 연속 5일", text: "이쯤 되면 영어가 당신을 공부해야 해요." },
			{ from: "목표 스쿼트, 새벽 3시 47분 체크", text: "새벽 3시 47분에 스쿼트요? 바닥도 자다가 깼겠어요." },
		],
		roast: [
			{ from: "목표 러닝", text: "러닝화가 어제 자기를 실내화로 알더라고요. 정체성 상담이 필요해요." },
			{ from: "목표 책 10쪽 읽기", text: "주인공이 3쪽에서 어제부터 한 발 들고 서 있어요. 이제 내려도 되냐고 물어보네요." },
			{ from: "목표 기타 연습", text: "기타 줄이 어제 최장 휴가 기록을 세웠어요. 사장님 최고래요." },
			{ from: "목표 요가", text: "요가 매트가 어제도 돌돌 말린 채 김밥 행세를 했어요. 연기가 늘었더라고요." },
			{ from: "목표 물 2리터 마시기", text: "어제 물컵이 당근마켓에 자기를 올렸어요. '거의 새것'이래요." },
		],
	},
	bro: {
		praise: [
			{
				from: "목표 책 읽기",
				text: "헤이 브로, 오늘은 드디어 책을 폈구나. 그건 네 인생의 엄청난 전환점이자 나비효과의 출발점이 될 거야.",
			},
			{ from: "목표 헬스, 기록 '스쿼트 100개'", text: "이봐 브로, 스쿼트 100개라니. 오늘 땅을 민 건 너였어. 지구가 살짝 움직였다고." },
			{ from: "목표 물 2리터 마시기", text: "브로, 넌 물을 마신 게 아니야. 강의 흐름을 네 안으로 바꾼 거지." },
			{ from: "목표 일기 쓰기, 기록 '한 줄 씀'", text: "브로, 한 줄이라고? 모든 전설은 첫 줄부터 시작됐어. 계속 써, 형제여." },
		],
		roast: [
			{ from: "목표 헬스", text: "헤이 브로, 어제 쉬었더군. 괜찮아, 전설도 충전은 해. 근데 넌 어제 100%였잖아." },
			{ from: "목표 책 읽기", text: "브로, 어제 책은 너를 믿고 덮여 있었어. 그 믿음이 아주 두꺼워졌더라고." },
			{ from: "목표 피아노 연습", text: "이봐 브로, 어제 네 피아노는 뚜껑을 덮고 선글라스를 꼈어. 은퇴한 록스타처럼." },
		],
	},
	meme: {
		praise: [
			{ from: "목표 헬스, 기록 '스쿼트 100개'", text: "스쿼트 100개 봤냐? 가슴이 웅장해진다." },
			{ from: "목표 영어 단어 30개", text: "단어 30개 실화냐? 토익이 떨고 있다." },
			{ from: "목표 방 청소", text: "방바닥 보이는 거 완전 럭키비키잖아." },
			{ from: "목표 러닝, 기록 '비 와서 실내에서 뜀'", text: "비 온다고? 오히려 좋아. 러닝머신 가즈아~" },
			{ from: "목표 기타 연습, 연속 4일", text: "중요한 건 꺾이지 않는 기타 줄." },
			{ from: "목표 책 읽기, 기록 '졸면서 읽음'", text: "“졸면서” 이 부분 진짜 감동. 어차피 오늘 울려고 했음." },
			{ from: "목표 헬스", text: "헬스장에 와졌어. 스쿼트가 해졌어." },
			{ from: "목표 요리", text: "이건 장원영 계란말이다. 완전히 야르다." },
		],
		roast: [
			{ from: "목표 헬스", text: "어제 헬스장 결석, 졌지만 잘 쉬었다." },
			{ from: "목표 러닝", text: "러닝화: 역시 신발장 밖은 위험해." },
			{ from: "목표 그림 그리기", text: "하마터면 피카소 될 뻔했다. 어제 큰일 날 뻔." },
			{ from: "목표 헬스", text: "헬스장 앞에서 난 이런 선택을 해버려. 귀가." },
			{ from: "목표 일기 쓰기", text: "어제 일기장 백지는 좀 밤티다. 일단 L을 가져가." },
		],
	},
	naruto: {
		praise: [
			{
				from: "목표 러닝, 기록 '공원 3바퀴'",
				text: "미안하다 이거 보여주려고 어그로 끌었다.. 공원 3바퀴 수준 ㄹㅇ실화냐? 진짜 세계관 최강자의 러닝이다.. 그 소파에 붙어 있던 사람이 맞나? 진짜 이 사람은 전설이다.. 공원 벤치들도 다 봤다는데 가슴이 웅장해진다..",
			},
			{
				from: "목표 책 읽기",
				text: "미안하다 이거 보여주려고 어그로 끌었다.. 책장 넘기는 수준 ㄹㅇ실화냐? 진짜 도서관 최강자들의 싸움이다.. 맨날 제목만 읽던 사람이 왕 같은 존재인 독서가가 됐다는 게 감격스럽고 가슴이 웅장해진다..",
			},
		],
		roast: [],
	},
	chat: {
		praise: [
			{ from: "목표 헬스, 기록 '스쿼트 100개 성공', chatMeme praise-stay", chat: { memeId: "praise-stay", top: "덤벨 그만두겠습니다", bottom: "평생 모시겠습니다" }, text: "스쿼트 100개를 보고 1분 만에 사표를 찢었대요." },
			{ from: "목표 방 청소, castHints 소파, chatMeme praise-stay", chat: { memeId: "praise-stay", top: "빗자루 그만두겠습니다", bottom: "평생 모시겠습니다" }, text: "송별회를 준비하던 소파만 난처해졌어요." },
			{ from: "목표 영어 단어 30개, chatMeme praise-cry", chat: { memeId: "praise-cry", top: "30개를 다 외웠다고?", bottom: "어차피 오늘 울려고 했음" }, text: "단어장이 눈물에 번져서 M부터는 안 보인대요." },
			{ from: "목표 운동, 기록 '퇴근하고 겨우 30분 채움', chatMeme praise-touching", chat: { memeId: "praise-touching", top: "“겨우 30분”", bottom: "← 이 부분 진짜 감동" }, text: "겸손까지 챙겨서 소파가 할 말을 잃었어요." },
			{ from: "목표 러닝, 기록 '러닝머신 5km', chatMeme praise-applause", chat: { memeId: "praise-applause", top: "객관적인 평가는 됐고", bottom: "무조건 박수갈채" }, text: "심사위원이 채점표를 찢고 일어났어요." },
			{ from: "목표 운동, 기록 '비 와서 집에서 홈트', chatMeme praise-flip", chat: { memeId: "praise-flip", top: "비 와서 쉴 줄 알았는데", bottom: "거실을 뒤집어 놓으셨다" }, text: "요가 매트가 아직도 어지럽대요." },
		],
		roast: [
			{ from: "목표 러닝, chatMeme chat-no-reply", chat: { memeId: "chat-no-reply", top: "24시간째 연락 없네", bottom: "잘 살아" }, text: "어제 러닝화가 보낸 마지막 문자." },
			{ from: "목표 피아노 연습, chatMeme chat-no-reply", chat: { memeId: "chat-no-reply", top: "하루 종일 뚜껑 닫혀 있네", bottom: "행복해라" }, text: "피아노한테 이별 통보 받으셨어요." },
			{ from: "목표 헬스, chatMeme chat-changed-mind", chat: { memeId: "chat-changed-mind", top: "헬스 포기하겠습니다", bottom: "헬스를 하겠습니다" }, text: "덤벨이 두 번째 문자를 보고 다시 긴장했대요." },
			{ from: "목표 그림 그리기, chatMeme chat-changed-mind", chat: { memeId: "chat-changed-mind", top: "그림 접겠습니다", bottom: "그림을 그리겠습니다" }, text: "1분 만의 은퇴 번복, 붓도 놀랐어요." },
		],
	},
};
