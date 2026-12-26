import { describe, expect, it } from "vitest";
import { seasonDday } from "./format.ts";

describe("seasonDday", () => {
	it("오늘을 넣어 12/31까지 남은 날을 센다", () => {
		expect(seasonDday("2026-12-26")).toBe("D-6");
		expect(seasonDday("2026-12-30")).toBe("D-2");
	});
	it("12/31 당일은 D-1, 지나면 끝", () => {
		expect(seasonDday("2026-12-31")).toBe("D-1");
		expect(seasonDday("2027-01-01")).toBe("끝");
	});
});
