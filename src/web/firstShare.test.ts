import { expect, it } from "vitest";
import { rememberFirstShare, takeFirstShare } from "./firstShare.ts";
import type { OnceStore } from "./tabOnce.ts";

const NOW = Date.parse("2026-12-27T12:00:00+09:00");

it("목표를 등록한 뒤 한 번만 띄운다", () => {
	const values = new Map<string, string>();
	const store: OnceStore = {
		getItem: (k) => values.get(k) ?? null,
		setItem: (k, v) => void values.set(k, v),
		removeItem: (k) => void values.delete(k),
	};
	expect(takeFirstShare(NOW, store)).toBe(false);
	rememberFirstShare(NOW, store);
	expect(takeFirstShare(NOW + 10_000, store)).toBe(true);
	expect(takeFirstShare(NOW + 10_000, store)).toBe(false);
});
