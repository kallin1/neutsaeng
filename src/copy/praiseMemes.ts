/**
 * 칭찬 문자 짤. 돌려까기(chatMemes.ts)와 같은 구조다: 말풍선 두 개로 상황을 만들고, 아래 문구(text)가 그 상황을 받아 주접으로 터뜨린다.
 * 카드 한 장이 농담 하나다. 문구에서 말풍선과 상관없는 다른 밈이나 새 주접을 꺼내지 않는다.
 *
 * - praise-cry: 놀라서 되묻기 / "어차피 오늘 울려고 했음"
 * - praise-stay: "그만두겠습니다" / "계속 모시겠습니다"(번복 문자)
 * - praise-touching: 기록에서 따온 말 / "← 이 부분 진짜 감동"
 * - praise-applause: "객관적인 평가는 됐고" / "무조건 박수갈채"
 * - praise-flip: 쉴 줄 알았다는 말 / "~을 뒤집어 놓으셨다"
 */
export const PRAISE_MEME_IDS = ["praise-cry", "praise-stay", "praise-touching", "praise-applause", "praise-flip"] as const;
export type PraiseMemeId = (typeof PRAISE_MEME_IDS)[number];

export function isPraiseMeme(id: string | undefined): id is PraiseMemeId {
	return PRAISE_MEME_IDS.some((x) => x === id);
}
