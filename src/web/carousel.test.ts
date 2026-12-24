import { describe, expect, it } from "vitest";
import { dragTargetIndex } from "./carousel.ts";

describe("dragTargetIndex", () => {
	const base = { startIndex: 1, width: 300, count: 3 };

	it("왼쪽으로 충분히 끌면 다음 카드, 오른쪽이면 이전 카드", () => {
		expect(dragTargetIndex({ ...base, dx: -60 })).toBe(2);
		expect(dragTargetIndex({ ...base, dx: 60 })).toBe(0);
	});

	it("조금만 끌면 제자리", () => {
		expect(dragTargetIndex({ ...base, dx: -45 })).toBe(1);
		expect(dragTargetIndex({ ...base, dx: 45 })).toBe(1);
	});

	it("양 끝을 넘지 않는다", () => {
		expect(dragTargetIndex({ ...base, startIndex: 2, dx: -200 })).toBe(2);
		expect(dragTargetIndex({ ...base, startIndex: 0, dx: 200 })).toBe(0);
	});
});
