import { describe, expect, it, vi } from "vitest";
import { shareImage, shareLink, shareUrl } from "./shareApi.ts";

const DATA = { text: "내 목표", url: "https://neutsaeng.conoz.workers.dev/s/AbCdEfGhIjKlMnOpQr_-09" };

describe("shareUrl", () => {
	it("공유 페이지 주소", () => {
		expect(shareUrl("https://neutsaeng.conoz.workers.dev", "AbCdEfGhIjKlMnOpQr_-09")).toBe(DATA.url);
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
