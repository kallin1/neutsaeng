import { describe, expect, it } from "vitest";
import { addDays, boardStartOf, daysBetween, daysLeft, deadlineOf, isServiceOpen, judgeDateOf, RELEASE_DATE, SEASON_LAST_DAY, weekdayOf } from "./day.ts";

/** 한국 시간(KST) 표기로 Date 를 만든다. */
const kst = (iso: string) => new Date(`${iso}+09:00`);

describe("judgeDateOf", () => {
	it("KST 낮 시간은 그날", () => {
		expect(judgeDateOf(kst("2026-12-24T15:00:00"))).toBe("2026-12-24");
	});

	it("KST 03:59:59 는 전날 몫", () => {
		expect(judgeDateOf(kst("2026-12-25T03:59:59"))).toBe("2026-12-24");
	});

	it("KST 03:59:59.999 도 전날 몫", () => {
		expect(judgeDateOf(kst("2026-12-25T03:59:59.999"))).toBe("2026-12-24");
	});

	it("KST 04:00:00 부터 새 판정일", () => {
		expect(judgeDateOf(kst("2026-12-25T04:00:00"))).toBe("2026-12-25");
	});

	it("KST 자정(00:00)은 전날 몫", () => {
		expect(judgeDateOf(kst("2026-12-25T00:00:00"))).toBe("2026-12-24");
	});

	it("연도 경계: 1/1 03:59 KST 는 12/31", () => {
		expect(judgeDateOf(kst("2027-01-01T03:59:00"))).toBe("2026-12-31");
	});

	it("UTC 로 표기한 같은 순간도 같은 결과", () => {
		// 2026-12-24T19:00:00Z = 2026-12-25 04:00 KST
		expect(judgeDateOf(new Date("2026-12-24T18:59:59Z"))).toBe("2026-12-24");
		expect(judgeDateOf(new Date("2026-12-24T19:00:00Z"))).toBe("2026-12-25");
	});

	it("잘못된 시각은 throw", () => {
		expect(() => judgeDateOf(new Date("invalid"))).toThrow(RangeError);
	});
});

describe("deadlineOf", () => {
	it("12/24 판정일의 마감은 12/25 04:00 KST", () => {
		expect(deadlineOf("2026-12-24").getTime()).toBe(kst("2026-12-25T04:00:00").getTime());
	});

	it("마감 시각은 다음 판정일에 속하고, 1ms 전은 그 판정일에 속한다", () => {
		const d = deadlineOf("2026-12-24");
		expect(judgeDateOf(d)).toBe("2026-12-25");
		expect(judgeDateOf(new Date(d.getTime() - 1))).toBe("2026-12-24");
	});

	it("시즌 마지막 날의 마감은 1/1 04:00 KST", () => {
		expect(deadlineOf(SEASON_LAST_DAY).getTime()).toBe(kst("2027-01-01T04:00:00").getTime());
	});

	it("형식이 틀리거나 없는 날짜는 throw", () => {
		expect(() => deadlineOf("2026-12-1")).toThrow(RangeError);
		expect(() => deadlineOf("2026-02-30")).toThrow(RangeError);
	});
});

describe("addDays", () => {
	it("월·연도 경계를 넘는다", () => {
		expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
		expect(addDays("2026-12-01", -1)).toBe("2026-11-30");
	});
});

describe("daysLeft", () => {
	it("12/24 낮 → 8", () => {
		expect(daysLeft(kst("2026-12-24T13:00:00"))).toBe(8);
	});

	it("12/31 23:00 → 1", () => {
		expect(daysLeft(kst("2026-12-31T23:00:00"))).toBe(1);
	});

	it("1/1 03:59:59 → 1 (아직 12/31 몫)", () => {
		expect(daysLeft(kst("2027-01-01T03:59:59"))).toBe(1);
	});

	it("1/1 04:00 → 0 (시즌 종료)", () => {
		expect(daysLeft(kst("2027-01-01T04:00:00"))).toBe(0);
	});

	it("시즌이 끝난 뒤에도 0", () => {
		expect(daysLeft(kst("2027-03-01T12:00:00"))).toBe(0);
	});
});

describe("daysBetween", () => {
	it("같은 날은 0, 다음 날은 1, 앞이면 음수", () => {
		expect(daysBetween("2026-12-22", "2026-12-22")).toBe(0);
		expect(daysBetween("2026-12-22", "2026-12-24")).toBe(2);
		expect(daysBetween("2026-12-24", "2026-12-22")).toBe(-2);
	});

	it("연도 경계를 넘는다", () => {
		expect(daysBetween("2026-12-31", "2027-01-01")).toBe(1);
	});
});

describe("weekdayOf", () => {
	it("2026-12-24 는 목요일, 2026-12-30 은 수요일", () => {
		expect(weekdayOf("2026-12-24")).toBe(4);
		expect(weekdayOf("2026-12-30")).toBe(3);
	});

	it("KST 새벽 4시 전에 본 판정일의 요일은 전날 요일", () => {
		// 12/31 00:47 KST 는 판정일 12/30(수)
		expect(weekdayOf(judgeDateOf(new Date("2026-12-31T00:47:52+09:00")))).toBe(3);
	});
});

describe("boardStartOf", () => {
	it("시즌 첫날 전에 시작했으면 자기 시작일부터", () => {
		expect(boardStartOf(addDays(RELEASE_DATE, -3))).toBe(addDays(RELEASE_DATE, -3));
	});

	it("시즌 첫날에 시작했으면 그날부터", () => {
		expect(boardStartOf(RELEASE_DATE)).toBe(RELEASE_DATE);
	});

	it("늦게 시작했어도 시즌 첫날부터(앞 칸은 시작 전)", () => {
		expect(boardStartOf(SEASON_LAST_DAY)).toBe(RELEASE_DATE);
	});
});

describe("isServiceOpen", () => {
	it("한국 12/26 03:59:59 까지는 닫혀 있다(판정일 12/25)", () => {
		expect(isServiceOpen(new Date("2026-12-26T03:59:59+09:00"))).toBe(false);
		expect(isServiceOpen(new Date("2026-12-23T12:00:00+09:00"))).toBe(false);
	});

	it("한국 12/26 04:00:00 부터 열린다", () => {
		expect(isServiceOpen(new Date("2026-12-26T04:00:00+09:00"))).toBe(true);
	});

	it("12/31→1/1 에도 열려 있다", () => {
		expect(isServiceOpen(new Date("2027-01-01T04:00:00+09:00"))).toBe(true);
	});
});
