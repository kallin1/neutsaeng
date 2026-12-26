import { describe, expect, it } from "vitest";
import { boardCells, seasonDates } from "./board.ts";

describe("seasonDates", () => {
	it("12/22 부터 12/31 까지 10일", () => {
		const dates = seasonDates("2026-12-22");
		expect(dates).toHaveLength(10);
		expect(dates[0]).toBe("2026-12-22");
		expect(dates.at(-1)).toBe("2026-12-31");
	});
});

describe("boardCells", () => {
	const base = { seasonStart: "2026-12-22", results: { "2026-12-22": "success" } as const };

	it("홈: 성공 · 실패(결과 없음) · 오늘 · 남음", () => {
		const cells = boardCells({ ...base, startDate: "2026-12-22", today: "2026-12-24", todayDone: false });
		expect(cells.slice(0, 4).map((c) => c.state)).toEqual(["success", "fail", "today", "left"]);
	});

	it("완료하면 오늘 칸이 성공", () => {
		const cells = boardCells({ ...base, startDate: "2026-12-22", today: "2026-12-24", todayDone: true });
		expect(cells[2]?.state).toBe("success");
	});

	it("실패로 남기면 오늘 칸이 실패", () => {
		const cells = boardCells({ ...base, startDate: "2026-12-22", today: "2026-12-24", todayDone: false, todayFailed: true });
		expect(cells[2]?.state).toBe("fail");
	});

	it("늦게 시작하면 앞 칸은 시작 전", () => {
		const cells = boardCells({
			seasonStart: "2026-12-22",
			startDate: "2026-12-29",
			today: "2026-12-30",
			results: { "2026-12-29": "success" },
			todayDone: false,
		});
		expect(cells.map((c) => c.state)).toEqual([
			"before", "before", "before", "before", "before", "before", "before",
			"success", "today", "left",
		]);
	});
});
