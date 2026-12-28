import { expect, it } from "vitest";
import { takeBetHint } from "./betHint.ts";

it("판정일마다 한 번만 띄운다", () => {
	const values = new Map<string, string>();
	const store = { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => void values.set(k, v) };
	expect(takeBetHint("2026-12-28", store)).toBe(true);
	expect(takeBetHint("2026-12-28", store)).toBe(false);
	expect(takeBetHint("2026-12-29", store)).toBe(true);
});

it("저장하지 못하는 브라우저에서는 띄우지 않는다", () => {
	const broken = {
		getItem: () => null,
		setItem: () => {
			throw new Error("막힘");
		},
	};
	expect(takeBetHint("2026-12-28", broken)).toBe(false);
	expect(takeBetHint("2026-12-28", null)).toBe(false);
});
