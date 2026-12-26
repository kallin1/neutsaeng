/**
 * 로그인 버튼이 갈 곳. 구글은 인앱 브라우저(웹뷰)에서 로그인을 막으므로(disallowed_useragent) 외부 브라우저로 넘기거나 안내한다.
 * 카카오 로그인은 인앱 브라우저에서도 된다.
 */

export type InAppBrowser = "kakaotalk" | "other";

/** 구글 로그인이 막히는 인앱 브라우저. 카카오톡만 외부 브라우저로 바로 넘길 수 있다. */
export function inAppBrowserOf(userAgent: string): InAppBrowser | null {
	if (/KAKAOTALK/i.test(userAgent)) return "kakaotalk";
	if (/Instagram|FBAN|FBAV|NAVER\(inapp|Line\/|DaumApps|everytimeApp|; wv\)/i.test(userAgent)) return "other";
	return null;
}

export type GoogleLogin = { kind: "navigate"; url: string } | { kind: "open-external-browser" };

/** 로그인 시작 경로. next 는 로그인 뒤 돌아갈 공유 페이지(/s/<ID>)이고, 서버가 그 꼴만 받는다. */
export function loginPath(provider: "kakao" | "google", next?: string): string {
	return next ? `/auth/${provider}?next=${encodeURIComponent(next)}` : `/auth/${provider}`;
}

let leaving = false;

/** 로그인 화면에서 제공자 화면으로 떠난다. 새 화면이 뜰 때까지 이 화면이 남아 있어, 그동안 다른 곳으로 옮기지 않게 표시한다 */
export function leaveToLogin(url: string): void {
	leaving = true;
	window.location.assign(url);
}

export function isLeavingToLogin(): boolean {
	return leaving;
}

/** 카카오톡이 이 주소를 외부 브라우저로 열게 하는 주소 */
export function kakaoExternalUrl(url: string): string {
	return `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}`;
}

export function googleLogin(userAgent: string, origin: string, next?: string): GoogleLogin {
	const loginUrl = `${origin}${loginPath("google", next)}`;
	const inApp = inAppBrowserOf(userAgent);
	if (inApp === "kakaotalk") return { kind: "navigate", url: kakaoExternalUrl(loginUrl) };
	if (inApp === "other") return { kind: "open-external-browser" };
	return { kind: "navigate", url: loginUrl };
}

/** 인증 함수가 /login?error=… 로 돌려보낼 때의 안내 */
export function loginErrorMessage(code: string | null): string | null {
	switch (code) {
		case null:
			return null;
		case "cancelled":
			return "로그인을 취소했어요.";
		case "provider":
			return "로그인 서비스와 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.";
		case "unreachable":
			return "지금 접속이 어려워요. 기록은 그대로 있으니 잠시 뒤 새로고침해 주세요.";
		case "session":
			return "다시 로그인해 주세요.";
		case "join_expired":
			return "가입 시간이 지났어요. 다시 로그인해 주세요.";
		case "not_open":
			return "늦생은 12/26에 열려요. 지금은 초대받은 사람만 가입할 수 있어요.";
		case "invite":
			return "초대 링크가 맞지 않아요. 받은 링크를 다시 확인해 주세요.";
		default:
			return "로그인하지 못했어요. 다시 시도해 주세요.";
	}
}
