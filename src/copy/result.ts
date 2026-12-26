import { isSeasonSuccess } from "../shared/season.ts";

/**
 * 결과 카드 한 줄 총평. 템플릿이고 AI 를 부르지 않는다.
 * 참여 일수가 사람마다 달라서(1~10일) 성공 일수 대신 "빠진 날 수"와 비율로 고른다.
 * TODO: 문구 다듬기
 */
export function resultComment(successDays: number, joinedDays: number): string {
	const missed = joinedDays - successDays;

	if (isSeasonSuccess(successDays, joinedDays)) {
		if (missed === 0 && joinedDays <= 2) return "짧고 굵게, 빈틈없이. 늦게 왔지만 완벽하게 끝냈어요.";
		if (missed === 0) return "하루도 안 빠졌다고요? 2026년이 당신 이름을 기억할 거예요.";
		return "하루 쉬어 갔어도 끝까지 왔네요. 2026년, 멋지게 마무리했어요.";
	}

	if (successDays === 0) return "올해는 쉬는 게 목표였던 걸로 할게요. 그건 완벽하게 해냈어요.";
	if (successDays * 2 >= joinedDays) return "절반은 해냈어요. 성공은 아니지만 실패라고 부르기엔 아까워요.";
	return "그래도 해낸 날이 있어요. 0이 아니라는 게 제일 중요하죠.";
}
