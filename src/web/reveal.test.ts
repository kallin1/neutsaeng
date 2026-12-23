import { describe, expect, it } from "vitest";
import { isRevealed, markRevealed, type KeyValueStore } from "./reveal.ts";

function memoryStore(initial: Record<string, string> = {}): KeyValueStore & { data: Record<string, string> } {
	const data = { ...initial };
	return {
		data,
		getItem: (key) => data[key] ?? null,
		setItem: (key, value) => {
			data[key] = value;
		},
	};
}

describe("isRevealed / markRevealed", () => {
	it("연 적이 없으면 닫힘", () => {
		expect(isRevealed("praise", "2026-12-24", memoryStore())).toBe(false);
	});

	it("연 판정일의 같은 종류만 열림", () => {
		const store = memoryStore();
		markRevealed("praise", "2026-12-24", store);
		expect(isRevealed("praise", "2026-12-24", store)).toBe(true);
		expect(isRevealed("roast", "2026-12-24", store)).toBe(false);
		expect(isRevealed("praise", "2026-12-25", store)).toBe(false);
	});

	it("새 판정일을 열면 그 종류의 이전 날은 지우고 다른 종류는 남긴다", () => {
		const store = memoryStore();
		markRevealed("roast", "2026-12-23", store);
		markRevealed("praise", "2026-12-24", store);
		markRevealed("praise", "2026-12-25", store);
		expect(JSON.parse(store.data.ns_revealed ?? "")).toEqual({ roast: "2026-12-23", praise: "2026-12-25" });
	});

	it("깨진 값은 연 적 없음으로 보고 덮어쓴다", () => {
		const store = memoryStore({ ns_revealed: "{oops" });
		expect(isRevealed("praise", "2026-12-24", store)).toBe(false);
		markRevealed("praise", "2026-12-24", store);
		expect(isRevealed("praise", "2026-12-24", store)).toBe(true);
	});

	it("문자열이 아닌 값은 버린다", () => {
		const store = memoryStore({ ns_revealed: JSON.stringify({ praise: 20261224, roast: "2026-12-23", other: "x" }) });
		markRevealed("praise", "2026-12-24", store);
		expect(JSON.parse(store.data.ns_revealed ?? "")).toEqual({ roast: "2026-12-23", praise: "2026-12-24" });
	});

	it("저장소를 못 쓰면 닫힘으로 보고 저장은 조용히 넘긴다", () => {
		const broken: KeyValueStore = {
			getItem: () => {
				throw new Error("denied");
			},
			setItem: () => {
				throw new Error("denied");
			},
		};
		expect(isRevealed("praise", "2026-12-24", broken)).toBe(false);
		expect(() => markRevealed("praise", "2026-12-24", broken)).not.toThrow();
		expect(isRevealed("praise", "2026-12-24", null)).toBe(false);
	});
});
