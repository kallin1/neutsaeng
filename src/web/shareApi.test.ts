import { describe, expect, it, vi } from "vitest";
import { shareLink, shareUrl } from "./shareApi.ts";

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
