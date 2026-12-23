import { describe, expect, it } from "vitest";
import type { KeyValueStore } from "./reveal.ts";
import { isSoundOn, setSoundOn } from "./sound.ts";

function memoryStore(): KeyValueStore {
	const data: Record<string, string> = {};
	return {
		getItem: (key) => data[key] ?? null,
		setItem: (key, value) => {
			data[key] = value;
		},
	};
}

describe("isSoundOn / setSoundOn", () => {
	it("처음에는 켜짐", () => {
		expect(isSoundOn(memoryStore())).toBe(true);
	});

	it("끄면 꺼지고 다시 켜면 켜진다", () => {
		const store = memoryStore();
		setSoundOn(false, store);
		expect(isSoundOn(store)).toBe(false);
		setSoundOn(true, store);
		expect(isSoundOn(store)).toBe(true);
	});

	it("저장소를 못 쓰면 켜짐으로 보고 저장은 조용히 넘긴다", () => {
		const broken: KeyValueStore = {
			getItem: () => {
				throw new Error("denied");
			},
			setItem: () => {
				throw new Error("denied");
			},
		};
		expect(isSoundOn(broken)).toBe(true);
		expect(() => setSoundOn(false, broken)).not.toThrow();
		expect(isSoundOn(null)).toBe(true);
	});
});
