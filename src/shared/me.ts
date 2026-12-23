/** 친구에게 보일 이름 최대 길이(글자 수) */
export const NAME_MAX_LENGTH = 10;

/** 앞뒤 공백을 빼고 안쪽 연속 공백은 하나로. 문자열이 아니거나 비었거나 너무 길거나 제어 문자가 있으면 null. */
export function normalizeDisplayName(raw: unknown): string | null {
	if (typeof raw !== "string" || /\p{Cc}/u.test(raw)) return null;
	const name = raw.trim().replace(/\s+/g, " ");
	const length = [...name].length;
	return length >= 1 && length <= NAME_MAX_LENGTH ? name : null;
}

/** GET /api/me 응답의 user. 로그인이 필요한 화면마다 받으므로 users 행만 읽는다. */
export interface AccountView {
	displayName: string;
	/** 연결된 소셜 계정이 없으면 null */
	provider: "kakao" | "google" | null;
	/** 가입한 판정일 */
	joinedDate: string;
}
