/**
 * 문자 화면 짤. 이미지 파일이 아니라 화면이 말풍선 두 개로 직접 그린다(저작권 걱정이 없다).
 * 말풍선 글은 CopyText.meme 의 top(먼저 온 문자)·bottom(다음 문자)에 담는다.
 */
export const CHAT_MEME_IDS = ["chat-no-reply", "chat-changed-mind"] as const;
export type ChatMemeId = (typeof CHAT_MEME_IDS)[number];

export function isChatMeme(id: string | undefined): id is ChatMemeId {
	return CHAT_MEME_IDS.some((x) => x === id);
}
