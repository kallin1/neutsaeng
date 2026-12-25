import { describe, expect, it } from "vitest";
import { backTarget, historyIndex, isPublicPath, isSharePath, previousPath, rememberPath } from "./back.ts";

const SHARE = "/s/AbCdEfGhIjKlMnOpQr_-09";

describe("historyIndex", () => {
	it("라우터가 적은 순서, 없으면 0", () => {
		expect(historyIndex({ idx: 2, key: "a" })).toBe(2);
		expect(historyIndex(null)).toBe(0);
		expect(historyIndex({ key: "a" })).toBe(0);
	});
});

describe("previousPath", () => {
	it("바로 앞 화면 주소", () => {
		rememberPath("/friends", 0);
		rememberPath(SHARE, 1);
		expect(previousPath(2)).toBe(SHARE);
		expect(previousPath(1)).toBe("/friends");
		expect(previousPath(0)).toBeUndefined();
	});

	it("같은 자리에 새 화면을 열면 새 주소로 바뀐다", () => {
		rememberPath("/account", 1);
		expect(previousPath(2)).toBe("/account");
	});
});

describe("isPublicPath, isSharePath", () => {
	it("첫 화면과 공유 화면만 로그인 없이 열린다", () => {
		expect([undefined, "/", SHARE, "/home", "/goal", "/card/result"].filter(isPublicPath)).toEqual(["/", SHARE]);
		expect([undefined, "/", SHARE, "/start"].filter(isSharePath)).toEqual([SHARE]);
	});
});

describe("backTarget", () => {
	it("앞 화면이 있으면 그 화면, 바로 열었으면 기본 화면", () => {
		expect(backTarget({ index: 1, fallback: "/home" })).toBe(-1);
		expect(backTarget({ index: 0, fallback: "/home" })).toBe("/home");
	});

	it("돌아가면 안 되는 앞 화면이면 기본 화면", () => {
		expect(backTarget({ index: 3, fallback: "/", blocked: true })).toBe("/");
	});
});
