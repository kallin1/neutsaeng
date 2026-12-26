import { describe, expect, it } from "vitest";
import { forgetShare, markShareLogin, pendingShare, rememberShare, takeShareLogin } from "./pendingShare.ts";
import { ONCE_LIMIT_MS, type OnceStore } from "./tabOnce.ts";

const NOW = Date.parse("2026-12-26T12:00:00+09:00");
const SHARE = { shareId: "AbCdEfGhIjKlMnOpQr_-09", name: "민지" };

function memoryStore(): OnceStore {
	const values = new Map<string, string>();
	return {
		getItem: (k) => values.get(k) ?? null,
		setItem: (k, v) => void values.set(k, v),
		removeItem: (k) => void values.delete(k),
	};
}

describe("takeShareLogin", () => {
	it("로그인하고 돌아온 그 링크에서 한 번만 참이고, 로그아웃하면 지워진다", () => {
		const store = memoryStore();
		markShareLogin(SHARE.shareId, NOW, store);
		expect(takeShareLogin(SHARE.shareId, NOW + 1, store)).toBe(true);
		expect(takeShareLogin(SHARE.shareId, NOW + 2, store)).toBe(false);
		markShareLogin(SHARE.shareId, NOW, store);
		expect(takeShareLogin("other", NOW + 1, store)).toBe(false);
		markShareLogin(SHARE.shareId, NOW, store);
		forgetShare(store);
		expect(takeShareLogin(SHARE.shareId, NOW + 1, store)).toBe(false);
	});
});

describe("pendingShare", () => {
	it("로그인 앞뒤로 여러 번 읽어도 남아 있고, 지우면 없다", () => {
		const store = memoryStore();
		rememberShare(SHARE, NOW, store);
		expect(pendingShare(NOW + 1, store)).toEqual(SHARE);
		expect(pendingShare(NOW + 2, store)).toEqual(SHARE);
		forgetShare(store);
		expect(pendingShare(NOW + 3, store)).toBeNull();
	});

	it("오래됐거나 깨졌거나 저장소가 막혔으면 없다", () => {
		const store = memoryStore();
		rememberShare(SHARE, NOW, store);
		expect(pendingShare(NOW + ONCE_LIMIT_MS + 1, store)).toBeNull();
		store.setItem("ns_share_to", JSON.stringify({ shareId: 1, at: NOW }));
		expect(pendingShare(NOW, store)).toBeNull();
		expect(pendingShare(NOW, null)).toBeNull();
	});
});
