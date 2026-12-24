import { describe, expect, it } from "vitest";
import { seasonDday } from "./format.ts";

describe("seasonDday", () => {
	it("12/31까지 남은 날을 센다", () => {
		expect(seasonDday("2026-12-24")).toBe("D-7");
		expect(seasonDday("2026-12-30")).toBe("D-1");
	});
	it("12/31 당일은 D-DAY, 지나면 끝", () => {
		expect(seasonDday("2026-12-31")).toBe("D-DAY");
		expect(seasonDday("2027-01-01")).toBe("끝");
	});
});
