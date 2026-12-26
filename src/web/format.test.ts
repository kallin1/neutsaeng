import { describe, expect, it } from "vitest";
import { countdownLines, seasonDday } from "./format.ts";

describe("countdownLines", () => {
	it("남은 날 수로 센다", () => {
		expect(countdownLines(6)).toEqual(["6.", "6주?", "6… 5… 4…"]);
	});
	it("마지막 날들은 0까지 내려가지 않고, 끝나면 숫자를 세지 않는다", () => {
		expect(countdownLines(2)).toEqual(["2.", "2주?", "2… 1…"]);
		expect(countdownLines(1)).toEqual(["1.", "1주?", "1…"]);
		expect(countdownLines(0)).toEqual(["끝."]);
	});
});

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
