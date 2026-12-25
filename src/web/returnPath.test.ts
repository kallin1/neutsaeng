import { describe, expect, it } from "vitest";
import { forgetReturnPath, isReturnPath, rememberReturnPath, takeReturnPath } from "./returnPath.ts";
import { ONCE_LIMIT_MS, type OnceStore } from "./tabOnce.ts";

const DAY = "/card/day?date=2026-12-24";
const NOW = Date.parse("2026-12-25T12:00:00+09:00");

function memoryStore(initial?: string) {
	const values = new Map<string, string>(initial === undefined ? [] : [["ns_return", initial]]);
	const store: OnceStore = {
		getItem: (k) => values.get(k) ?? null,
		setItem: (k, v) => void values.set(k, v),
		removeItem: (k) => void values.delete(k),
	};
	return { store, values };
}

describe("isReturnPath", () => {
	it("공유 카드와 로그인해야 보는 화면만 받는다", () => {
		for (const path of [DAY, "/card/result", "/friends", "/history", "/account", "/goal/edit", "/bets"]) expect(isReturnPath(path)).toBe(true);
	});

	it("다른 값은 버린다", () => {
		const bad = [
			"",
			"/home",
			"/goal",
			"/login",
			"/friends/",
			"/friends?x=1",
			"//friends",
			"/s/AbCdEfGhIjKlMnOpQr_-09",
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
		expect(takeReturnPath(NOW + ONCE_LIMIT_MS, store)).toBe(DAY);
		rememberReturnPath(DAY, NOW, store);
		expect(takeReturnPath(NOW + ONCE_LIMIT_MS + 1, store)).toBeNull();
		expect(values.size).toBe(0);
	});

	it("다른 경로는 저장하지 않고, 앞서 남은 값도 지운다", () => {
		const { store, values } = memoryStore();
		rememberReturnPath("/friends", NOW, store);
		rememberReturnPath("/home", NOW, store);
		expect(values.size).toBe(0);
	});

	it("잊으면 돌아가지 않는다", () => {
		const { store } = memoryStore();
		rememberReturnPath("/friends", NOW, store);
		forgetReturnPath(store);
		expect(takeReturnPath(NOW, store)).toBeNull();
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
		const blocked: OnceStore = { getItem: fail, setItem: fail, removeItem: fail };
		for (const store of [null, blocked]) {
			expect(() => rememberReturnPath(DAY, NOW, store)).not.toThrow();
			expect(takeReturnPath(NOW, store)).toBeNull();
		}
	});
});
