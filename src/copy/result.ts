import { isSeasonSuccess } from "../shared/season.ts";

/**
 * 결과 카드 한 줄 총평. 템플릿이고 AI 를 부르지 않는다.
 * 참여 일수가 사람마다 달라서(1~10일) 성공 일수 대신 "빠진 날 수"와 비율로 고른다.
 * 카드에 두 줄로 나오도록 문장 사이에서만 줄을 바꾼다. 한 줄이 카드 폭을 넘지 않게 짧게 쓴다.
 */
export function resultComment(successDays: number, joinedDays: number): string {
	const missed = joinedDays - successDays;

	if (isSeasonSuccess(successDays, joinedDays)) {
		if (missed === 0 && joinedDays <= 2) return "짧고 굵게, 빈틈없이.\n늦게 왔지만 완벽하게 끝냈어요.";
		if (missed === 0) return "하루도 안 빠졌다고요?\n2026년이 당신 이름을 기억할 거예요.";
		return "하루 쉬어 갔어도 끝까지 왔네요.\n2026년, 멋지게 마무리했어요.";
	}

	if (successDays === 0) return "올해는 쉬는 게 목표였던 걸로 할게요.\n그건 완벽하게 해냈어요.";
	if (successDays * 2 >= joinedDays) return "연말에 이만큼 해낸 사람, 흔치 않아요.\n2026년 끝자락을 제대로 불태웠네요.";
	return "그래도 해낸 날이 있어요.\n0이 아니라는 게 제일 중요하죠.";
}
