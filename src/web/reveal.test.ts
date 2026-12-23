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

	it("지난 판정일을 열어도 다른 날과 다른 종류는 그대로 둔다", () => {
		const store = memoryStore();
		markRevealed("roast", "2026-12-23", store);
		markRevealed("praise", "2026-12-25", store);
		markRevealed("praise", "2026-12-24", store);
		markRevealed("praise", "2026-12-24", store);
		expect(JSON.parse(store.data.ns_revealed ?? "")).toEqual({ praise: ["2026-12-24", "2026-12-25"], roast: ["2026-12-23"] });
		expect(isRevealed("praise", "2026-12-25", store)).toBe(true);
	});

	it("예전 형식(종류마다 판정일 하나)도 연 것으로 읽는다", () => {
		const store = memoryStore({ ns_revealed: JSON.stringify({ praise: "2026-12-24", roast: "2026-12-23" }) });
		expect(isRevealed("praise", "2026-12-24", store)).toBe(true);
		markRevealed("praise", "2026-12-25", store);
		expect(JSON.parse(store.data.ns_revealed ?? "")).toEqual({ praise: ["2026-12-24", "2026-12-25"], roast: ["2026-12-23"] });
	});

	it("종류마다 최근 31일만 남긴다", () => {
		const old = Array.from({ length: 30 }, (_, i) => `2026-11-${String(i + 1).padStart(2, "0")}`);
		const store = memoryStore({ ns_revealed: JSON.stringify({ praise: [...old, "2026-12-01"] }) });
		markRevealed("praise", "2026-12-24", store);
		expect(isRevealed("praise", "2026-11-01", store)).toBe(false);
		expect(isRevealed("praise", "2026-11-02", store)).toBe(true);
		expect(isRevealed("praise", "2026-12-24", store)).toBe(true);
	});

	it("깨진 값은 연 적 없음으로 보고 덮어쓴다", () => {
		const store = memoryStore({ ns_revealed: "{oops" });
		expect(isRevealed("praise", "2026-12-24", store)).toBe(false);
		markRevealed("praise", "2026-12-24", store);
		expect(isRevealed("praise", "2026-12-24", store)).toBe(true);
	});

	it("문자열이 아닌 값은 버린다", () => {
		const store = memoryStore({ ns_revealed: JSON.stringify({ praise: [20261224, "2026-12-22"], roast: 5, other: "x" }) });
		markRevealed("praise", "2026-12-24", store);
		expect(JSON.parse(store.data.ns_revealed ?? "")).toEqual({ praise: ["2026-12-22", "2026-12-24"], roast: [] });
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
