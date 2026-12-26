import { afterEach, describe, expect, it, vi } from "vitest";
import { canShareFiles, canStart, needsExternalBrowser, recordShareView, shareImage, shareLink, shareUrl, startDaysLeft } from "./shareApi.ts";

const DATA = { text: "내 목표", url: "https://neutsaeng.conoz.workers.dev/s/AbCdEfGhIjKlMnOpQr_-09" };

describe("shareUrl", () => {
	it("공유 페이지 주소", () => {
		expect(shareUrl("https://neutsaeng.conoz.workers.dev", "AbCdEfGhIjKlMnOpQr_-09")).toBe(DATA.url);
	});
});

describe("recordShareView", () => {
	afterEach(() => vi.unstubAllGlobals());

	const answer = (status: number, body: unknown) => vi.stubGlobal("fetch", vi.fn(async () => Response.json(body, { status })));
	const seen = { ok: true, myBet: null, goalChanged: false, shareTo: null };

	it("링크 주인, 목표 있는 사람, 목표 없는 사람을 가른다", async () => {
		answer(200, { ...seen, isOwner: true, hasGoal: true });
		expect((await recordShareView("a")).viewer).toBe("owner");
		answer(200, { ...seen, isOwner: false, hasGoal: true });
		expect((await recordShareView("a")).viewer).toBe("hasGoal");
		answer(200, { ...seen, isOwner: false, hasGoal: false });
		expect((await recordShareView("a")).viewer).toBe("noGoal");
	});

	it("내 베팅과 목표 바뀜을 그대로 넘긴다", async () => {
		answer(200, { ...seen, myBet: { pick: "fail", updatedAt: 1 }, isOwner: false, hasGoal: true, shareTo: "u1" });
		expect(await recordShareView("a")).toEqual({ viewer: "hasGoal", myBet: "fail", myBetAt: 1, goalChanged: false, shareTo: "u1" });
		answer(200, { ...seen, goalChanged: true, isOwner: false, hasGoal: false });
		expect(await recordShareView("a")).toEqual({ viewer: "noGoal", myBet: null, myBetAt: null, goalChanged: true, shareTo: null });
	});

	it("401 은 로그인 안 한 사람, 서버와 네트워크 오류는 모르는 사람", async () => {
		answer(401, { ok: false });
		expect((await recordShareView("a")).viewer).toBe("guest");
		answer(500, { ok: false });
		expect((await recordShareView("a")).viewer).toBe("unknown");
		vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("offline"))));
		expect((await recordShareView("a")).viewer).toBe("unknown");
	});
});

describe("canStart", () => {
	it("로그인 안 한 사람과 목표 없는 사람만", () => {
		expect((["guest", "noGoal", "hasGoal", "owner", "unknown"] as const).filter(canStart)).toEqual(["guest", "noGoal"]);
	});
});

describe("startDaysLeft", () => {
	it("시작할 수 있는 사람에게 남은 날, 시즌이 끝났으면 없다", () => {
		expect(startDaysLeft("guest", 6)).toBe(6);
		expect(startDaysLeft("noGoal", 1)).toBe(1);
		expect(startDaysLeft("guest", 0)).toBeNull();
		expect(startDaysLeft("hasGoal", 6)).toBeNull();
	});
});

describe("shareLink", () => {
	const TOUCH = true;
	const PC = false;

	it("휴대폰은 공유 시트를 연다", async () => {
		const share = vi.fn(async () => undefined);
		const writeText = vi.fn(async () => undefined);
		expect(await shareLink(DATA, { share, clipboard: { writeText } }, TOUCH)).toBe("shared");
		expect(share).toHaveBeenCalledWith(DATA);
		expect(writeText).not.toHaveBeenCalled();
	});

	it("PC 는 공유 기능이 있어도 링크를 복사한다", async () => {
		const share = vi.fn(async () => undefined);
		const writeText = vi.fn(async () => undefined);
		expect(await shareLink(DATA, { share, clipboard: { writeText } }, PC)).toBe("copied");
		expect(share).not.toHaveBeenCalled();
		expect(writeText).toHaveBeenCalledWith(DATA.url);
	});

	it("휴대폰에서 공유 시트를 닫으면 복사하지 않는다", async () => {
		const writeText = vi.fn(async () => undefined);
		const share = vi.fn(async () => {
			throw new DOMException("cancel", "AbortError");
		});
		expect(await shareLink(DATA, { share, clipboard: { writeText } }, TOUCH)).toBe("cancelled");
		expect(writeText).not.toHaveBeenCalled();
	});

	it("휴대폰에서 공유 시트가 없거나 막히면 링크를 복사한다", async () => {
		const writeText = vi.fn(async () => undefined);
		expect(await shareLink(DATA, { clipboard: { writeText } }, TOUCH)).toBe("copied");
		const share = vi.fn(async () => {
			throw new DOMException("no gesture", "NotAllowedError");
		});
		expect(await shareLink(DATA, { share, clipboard: { writeText } }, TOUCH)).toBe("copied");
		expect(writeText).toHaveBeenCalledWith(DATA.url);
	});

	it("복사도 안 되면 failed", async () => {
		expect(await shareLink(DATA, {}, PC)).toBe("failed");
		const writeText = vi.fn(async () => {
			throw new Error("denied");
		});
		expect(await shareLink(DATA, { clipboard: { writeText } }, PC)).toBe("failed");
	});
});

describe("canShareFiles, needsExternalBrowser", () => {
	const share = async () => undefined;
	const KAKAOTALK = "Mozilla/5.0 (Linux; Android 14; SM-S921N) Chrome/131.0 Mobile Safari/537.36 KAKAOTALK 10.8.5";
	const INSTAGRAM = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Instagram 350.0.0";
	const CHROME = "Mozilla/5.0 (Linux; Android 14; SM-S921N) Chrome/131.0 Mobile Safari/537.36";

	it("png 파일로 물어본다", () => {
		const canShare = vi.fn((data?: ShareData) => data?.files?.[0]?.type === "image/png");
		expect(canShareFiles({ share, canShare })).toBe(true);
	});

	it("share 나 canShare 가 없거나 canShare 가 false 면 안 된다", () => {
		expect(canShareFiles({})).toBe(false);
		expect(canShareFiles({ share })).toBe(false);
		expect(canShareFiles({ canShare: () => true })).toBe(false);
		expect(canShareFiles({ share, canShare: () => false })).toBe(false);
	});

	it("파일 공유가 안 되는 카카오톡만 외부 브라우저로 연다", () => {
		expect(needsExternalBrowser(KAKAOTALK, {})).toBe(true);
		expect(needsExternalBrowser(KAKAOTALK, { share, canShare: () => true })).toBe(false);
		expect(needsExternalBrowser(INSTAGRAM, {})).toBe(false);
		expect(needsExternalBrowser(CHROME, {})).toBe(false);
	});
});

describe("shareImage", () => {
	const TOUCH = true;
	const PC = false;
	const file = new File(["png"], "card.png", { type: "image/png" });

	it("휴대폰에서 파일을 공유할 수 있으면 파일만 보낸다", async () => {
		const share = vi.fn(async () => undefined);
		expect(await shareImage(file, { share, canShare: () => true }, TOUCH)).toBe("shared");
		expect(share).toHaveBeenCalledWith({ files: [file] });
	});

	it("share 는 누른 그 자리에서 부른다", () => {
		const share = vi.fn(async () => undefined);
		void shareImage(file, { share, canShare: () => true }, TOUCH);
		expect(share).toHaveBeenCalledOnce();
	});

	it("휴대폰에서 파일 공유가 안 되면 이미지를 보여 준다", async () => {
		const share = vi.fn(async () => undefined);
		expect(await shareImage(file, { share, canShare: () => false }, TOUCH)).toBe("preview");
		expect(await shareImage(file, { share }, TOUCH)).toBe("preview");
		expect(await shareImage(file, {}, TOUCH)).toBe("preview");
		expect(share).not.toHaveBeenCalled();
	});

	it("공유 시트가 막히면 이미지를 보여 주고, 닫으면 아무것도 하지 않는다", async () => {
		const blocked = vi.fn(async () => {
			throw new DOMException("no gesture", "NotAllowedError");
		});
		expect(await shareImage(file, { share: blocked, canShare: () => true }, TOUCH)).toBe("preview");
		const closed = vi.fn(async () => {
			throw new DOMException("cancel", "AbortError");
		});
		expect(await shareImage(file, { share: closed, canShare: () => true }, TOUCH)).toBe("cancelled");
	});

	it("PC 는 공유 기능이 있어도 내려받는다", async () => {
		const share = vi.fn(async () => undefined);
		expect(await shareImage(file, { share, canShare: () => true }, PC)).toBe("download");
		expect(share).not.toHaveBeenCalled();
	});
});
