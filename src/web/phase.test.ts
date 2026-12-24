import { describe, expect, it } from "vitest";
import { phaseOf } from "./phase.ts";

describe("phaseOf", () => {
	it("남은 날이 5일 이상이면 start, 몸통은 그대로", () => {
		expect(phaseOf("2026-12-26", "2026-12-26")).toMatchObject({ phase: "start", badge: "D-5", wax: 1 });
	});

	it("2~4일 남으면 mid", () => {
		expect(phaseOf("2026-12-27", "2026-12-26").phase).toBe("mid");
		expect(phaseOf("2026-12-29", "2026-12-26")).toMatchObject({ phase: "mid", badge: "D-2", wax: 3 / 6 });
	});

	it("하루 남으면 last, 마지막 날은 D-DAY", () => {
		expect(phaseOf("2026-12-30", "2026-12-26")).toMatchObject({ phase: "last", badge: "D-1" });
		expect(phaseOf("2026-12-31", "2026-12-26")).toMatchObject({ phase: "last", badge: "D-DAY", wax: 1 / 6 });
	});

	it("12/31 다음 판정일부터 closed", () => {
		expect(phaseOf("2027-01-01", "2026-12-26")).toMatchObject({ phase: "closed", badge: "CLOSED", wax: 0 });
	});

	it("늦게 온 사람은 자기 참여 기간 기준으로 녹는다", () => {
		expect(phaseOf("2026-12-31", "2026-12-31").wax).toBe(1);
	});
});
