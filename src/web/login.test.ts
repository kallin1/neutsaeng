import { describe, expect, it } from "vitest";
import { googleLogin, inAppBrowserOf, kakaoExternalUrl, loginErrorMessage, loginPath } from "./login.ts";

const ORIGIN = "https://neutsaeng.conoz.workers.dev";
const CHROME = "Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const KAKAOTALK = `${CHROME} KAKAOTALK 10.8.5`;
const INSTAGRAM = `${SAFARI} Instagram 350.0.0`;
const ANDROID_WEBVIEW = "Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36";

describe("inAppBrowserOf", () => {
	it("카카오톡·그 밖의 인앱 브라우저·일반 브라우저를 구분한다", () => {
		expect(inAppBrowserOf(KAKAOTALK)).toBe("kakaotalk");
		expect(inAppBrowserOf(INSTAGRAM)).toBe("other");
		expect(inAppBrowserOf(ANDROID_WEBVIEW)).toBe("other");
		expect(inAppBrowserOf(CHROME)).toBeNull();
		expect(inAppBrowserOf(SAFARI)).toBeNull();
	});
});

describe("kakaoExternalUrl", () => {
	it("쿼리까지 한 값으로 묶는다", () => {
		expect(kakaoExternalUrl(`${ORIGIN}/card/day?date=2026-12-24`)).toBe(
			"kakaotalk://web/openExternal?url=https%3A%2F%2Fneutsaeng.conoz.workers.dev%2Fcard%2Fday%3Fdate%3D2026-12-24",
		);
	});
});

describe("googleLogin", () => {
	it("일반 브라우저는 바로 구글 로그인으로", () => {
		expect(googleLogin(CHROME, ORIGIN)).toEqual({ kind: "navigate", url: `${ORIGIN}/auth/google` });
	});

	it("카카오톡은 외부 브라우저에서 구글 로그인을 연다", () => {
		expect(googleLogin(KAKAOTALK, ORIGIN)).toEqual({
			kind: "navigate",
			url: `kakaotalk://web/openExternal?url=${encodeURIComponent(`${ORIGIN}/auth/google`)}`,
		});
	});

	it("그 밖의 인앱 브라우저는 외부 브라우저로 열라고 안내한다", () => {
		expect(googleLogin(INSTAGRAM, ORIGIN)).toEqual({ kind: "open-external-browser" });
	});

	it("돌아갈 공유 페이지가 있으면 외부 브라우저로 넘길 때도 next 를 붙인다", () => {
		const url = `${ORIGIN}/auth/google?next=${encodeURIComponent("/s/AbCdEfGhIjKlMnOpQr_-09")}`;
		expect(googleLogin(CHROME, ORIGIN, "/s/AbCdEfGhIjKlMnOpQr_-09")).toEqual({ kind: "navigate", url });
		expect(googleLogin(KAKAOTALK, ORIGIN, "/s/AbCdEfGhIjKlMnOpQr_-09")).toEqual({
			kind: "navigate",
			url: `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}`,
		});
	});
});

describe("loginPath", () => {
	it("next 가 있으면 쿼리로 붙인다", () => {
		expect(loginPath("kakao")).toBe("/auth/kakao");
		expect(loginPath("kakao", "/s/AbCdEfGhIjKlMnOpQr_-09")).toBe("/auth/kakao?next=%2Fs%2FAbCdEfGhIjKlMnOpQr_-09");
	});
});

describe("loginErrorMessage", () => {
	it("오류가 없으면 안내도 없다", () => {
		expect(loginErrorMessage(null)).toBeNull();
	});

	it("모르는 코드도 일반 안내를 보여준다", () => {
		expect(loginErrorMessage("cancelled")).toBe("로그인을 취소했어요.");
		expect(loginErrorMessage("join_expired")).toBe("가입 시간이 지났어요. 다시 로그인해 주세요.");
		expect(loginErrorMessage("state")).toBe("로그인하지 못했어요. 다시 시도해 주세요.");
	});
});
