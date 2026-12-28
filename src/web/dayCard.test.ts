import { describe, expect, it } from "vitest";
import { fallbackSeed, pickFallback } from "../copy/fallback.ts";
import type { CardsView } from "../shared/cards.ts";
import type { HomeView } from "../shared/home.ts";
import { dayShareCardOf } from "./dayCard.ts";

const goal = {
	text: "하루 30분 운동",
	startDate: "2026-12-22",
	endDate: "2026-12-31",
	joinedDays: 10,
	editDeadlineDate: "2026-12-26",
	edited: false,
	editableToday: true,
};

const home = (v: Partial<HomeView> = {}): HomeView => ({
	today: "2026-12-25",
	goal,
	todayCheck: null,
	todayFailed: false,
	todayCopy: null,
	todayOpened: false,
	results: { "2026-12-22": "success", "2026-12-23": "fail", "2026-12-24": "success" },
	yesterday: { judgeDate: "2026-12-24", result: "success", copy: null, note: null, opened: false },
	betCounts: { success: 0, fail: 0 },
	hasMyBet: false,
	shareId: null,
	...v,
});

const cards = (list: CardsView["cards"] = []): CardsView => ({ today: "2026-12-25", startDate: goal.startDate, goalText: goal.text, cards: list, pendingRoast: null });

const praise = (judgeDate: string, note: string | null) => ({
	judgeDate,
	copy: { kind: "praise", text: "칭찬", source: "ai" } as const,
	note,
	opened: false,
});
const roast = (judgeDate: string) => ({ judgeDate, copy: { kind: "roast", text: "실패 문구", source: "spare" } as const, note: null, opened: false });

describe("dayShareCardOf", () => {
	it("지난 칭찬 카드: 그날까지의 성공 수", () => {
		expect(dayShareCardOf("2026-12-24", home(), cards([praise("2026-12-24", "공원 3바퀴")]))).toEqual({
			judgeDate: "2026-12-24",
			kind: "praise",
			text: "칭찬",
			note: "공원 3바퀴",
			goal: "하루 30분 운동",
			dayNumber: 3,
			successDays: 2,
		});
	});

	it("실패 카드는 한 줄 기록이 없고 그날 뒤 결과는 세지 않는다", () => {
		const card = dayShareCardOf("2026-12-23", home(), cards([roast("2026-12-23")]));
		expect(card).toMatchObject({ kind: "roast", note: null, dayNumber: 2, successDays: 1 });
	});

	it("오늘 칭찬은 오늘 체크를 성공에 더한다", () => {
		const today = home({ todayCheck: { judgeDate: "2026-12-25", checkedAt: 0, note: null } });
		expect(dayShareCardOf("2026-12-25", today, cards([praise("2026-12-25", null)]))).toMatchObject({
			note: null,
			dayNumber: 4,
			successDays: 3,
		});
	});

	it("빈 한 줄 기록은 없는 것으로 본다", () => {
		expect(dayShareCardOf("2026-12-24", home(), cards([praise("2026-12-24", "")]))?.note).toBeNull();
	});

	it("오늘 칭찬을 못 받았으면 홈 카드와 같은 공용 문구", () => {
		const today = home({ todayCheck: { judgeDate: "2026-12-25", checkedAt: 0, note: "20분" } });
		expect(dayShareCardOf("2026-12-25", today, cards())).toMatchObject({
			kind: "praise",
			text: pickFallback("praise", fallbackSeed("2026-12-25")),
			note: "20분",
		});
	});

	it("오늘을 실패로 남겼는데 카드를 못 받았으면 홈과 같은 공용 문구", () => {
		expect(dayShareCardOf("2026-12-25", home({ todayFailed: true }), cards())).toMatchObject({
			kind: "roast",
			text: pickFallback("roast", fallbackSeed("2026-12-25"), true),
			successDays: 2,
		});
	});

	it("어제 실패 카드를 못 받았으면 공용 문구", () => {
		const failed = home({ yesterday: { judgeDate: "2026-12-24", result: "fail", copy: null, note: null, opened: false } });
		expect(dayShareCardOf("2026-12-24", failed, cards())).toMatchObject({
			kind: "roast",
			text: pickFallback("roast", fallbackSeed("2026-12-24")),
			note: null,
		});
	});

	it("받은 카드가 없는 날, 잘못된 날짜, 목표가 없으면 null", () => {
		expect(dayShareCardOf("2026-12-22", home(), cards())).toBeNull();
		expect(dayShareCardOf("2026-13-01", home(), cards())).toBeNull();
		expect(dayShareCardOf("2026-12-24", home({ goal: null }), cards([praise("2026-12-24", null)]))).toBeNull();
	});

	it("목표를 고치기 전에 받은 카드면 null", () => {
		const edited = home({ goal: { ...goal, startDate: "2026-12-25", joinedDays: 7, edited: true } });
		expect(dayShareCardOf("2026-12-24", edited, cards([praise("2026-12-24", null)]))).toBeNull();
	});

	it("문자 화면 짤이 있으면 공유 카드에도 싣는다", () => {
		const meme = { memeId: "chat-no-reply", top: "24시간째 연락 없네", bottom: "잘 살아" };
		const stored = roast("2026-12-24");
		const card = dayShareCardOf("2026-12-24", home(), cards([{ ...stored, copy: { ...stored.copy, meme } }]));
		expect(card?.meme).toEqual(meme);
	});
});
