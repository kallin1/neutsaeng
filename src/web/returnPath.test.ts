import { describe, expect, it } from "vitest";
import { isReturnPath, rememberReturnPath, RETURN_LIMIT_MS, takeReturnPath, type ReturnStore } from "./returnPath.ts";

const DAY = "/card/day?date=2026-12-24";
const NOW = Date.parse("2026-12-25T12:00:00+09:00");

function memoryStore(initial?: string) {
	const values = new Map<string, string>(initial === undefined ? [] : [["ns_return", initial]]);
	const store: ReturnStore = {
		getItem: (k) => values.get(k) ?? null,
		setItem: (k, v) => void values.set(k, v),
		removeItem: (k) => void values.delete(k),
	};
	return { store, values };
}

describe("isReturnPath", () => {
	it("공유 카드 주소만 받는다", () => {
		expect(isReturnPath(DAY)).toBe(true);
		expect(isReturnPath("/card/result")).toBe(true);
	});

	it("다른 값은 버린다", () => {
		const bad = [
			"",
			"/home",
			"/card/day",
			"/card/day?date=",
			"/card/day?date=2026-12-2",
			`${DAY}&x=1`,
			`${DAY}\n`,
			`${DAY}#x`,
			"/card/result?x=1",
			"/card/result/",
			"/card/meme",
			`//evil.example${DAY}`,
			`https://evil.example${DAY}`,
			"javascript:alert(1)",
			null,
			1,
		];
		for (const path of bad) expect(isReturnPath(path)).toBe(false);
	});
});

describe("rememberReturnPath, takeReturnPath", () => {
	it("한 번 꺼내면 지워진다", () => {
		const { store } = memoryStore();
		rememberReturnPath(DAY, NOW, store);
		expect(takeReturnPath(NOW + 1000, store)).toBe(DAY);
		expect(takeReturnPath(NOW + 1000, store)).toBeNull();
	});

	it("10분까지는 쓰고, 넘으면 버리고 지운다", () => {
		const { store, values } = memoryStore();
		rememberReturnPath(DAY, NOW, store);
		expect(takeReturnPath(NOW + RETURN_LIMIT_MS, store)).toBe(DAY);
		rememberReturnPath(DAY, NOW, store);
		expect(takeReturnPath(NOW + RETURN_LIMIT_MS + 1, store)).toBeNull();
		expect(values.size).toBe(0);
	});

	it("다른 경로는 저장하지 않는다", () => {
		const { store, values } = memoryStore();
		rememberReturnPath("/home", NOW, store);
		expect(values.size).toBe(0);
	});

	it("저장된 값이 이상하면 버리고 지운다", () => {
		const at = NOW;
		const bad = ["{", "null", "1", JSON.stringify({ path: "//evil.example", at }), JSON.stringify({ path: DAY }), JSON.stringify({ path: DAY, at: NOW + 1 })];
		for (const raw of bad) {
			const { store, values } = memoryStore(raw);
			expect(takeReturnPath(NOW, store)).toBeNull();
			expect(values.size).toBe(0);
		}
	});

	it("저장소가 없거나 막혀도 예외를 던지지 않는다", () => {
		const fail = () => {
			throw new DOMException("denied", "SecurityError");
		};
		const blocked: ReturnStore = { getItem: fail, setItem: fail, removeItem: fail };
		for (const store of [null, blocked]) {
			expect(() => rememberReturnPath(DAY, NOW, store)).not.toThrow();
			expect(takeReturnPath(NOW, store)).toBeNull();
		}
	});
});
