import { describe, expect, it } from "vitest";
import type { YesterdayView } from "../shared/home.ts";
import { cardKeyOf, homeCardOf, shouldAutoOpen } from "./homeCard.ts";

const praise = { kind: "praise", text: "오늘 칭찬", source: "ai" } as const;
const roast = { kind: "roast", text: "어제 돌려까기", source: "spare" } as const;
const base = { today: "2026-12-25", todayDone: false, todayFailed: false, todayNote: "", todayCopy: null, todayOpened: false, yesterday: null };
const yesterday = (v: Partial<YesterdayView>): YesterdayView => ({
	judgeDate: "2026-12-24",
	result: "fail",
	copy: null,
	note: null,
	opened: false,
	...v,
});

describe("homeCardOf", () => {
	it("오늘 체크했으면 어제 결과와 상관없이 오늘의 칭찬", () => {
		expect(
			homeCardOf({ ...base, todayDone: true, todayNote: "20분", todayCopy: praise, yesterday: yesterday({ copy: roast }) }),
		).toEqual({ judgeDate: "2026-12-25", kind: "praise", title: "오늘의 카드", copy: praise, note: "20분", opened: false });
	});

	it("오늘 칭찬을 아직 못 받았으면 copy null", () => {
		expect(homeCardOf({ ...base, todayDone: true })?.copy).toBeNull();
	});

	it("오늘을 실패로 남겼으면 어제 결과와 상관없이 오늘의 돌려까기", () => {
		expect(homeCardOf({ ...base, todayFailed: true, todayCopy: roast, yesterday: yesterday({ result: "success", copy: praise }) })).toEqual({
			judgeDate: "2026-12-25",
			kind: "roast",
			title: "오늘의 카드",
			copy: roast,
			note: null,
			opened: false,
		});
	});

	it("오늘 안 했고 어제 실패면 어제의 돌려까기(아직 없으면 copy null)", () => {
		expect(homeCardOf({ ...base, yesterday: yesterday({ copy: roast }) })).toEqual({
			judgeDate: "2026-12-24",
			kind: "roast",
			title: "어제의 카드",
			copy: roast,
			note: null,
			opened: false,
		});
		expect(homeCardOf({ ...base, yesterday: yesterday({}) })).toMatchObject({ kind: "roast", copy: null });
	});

	it("오늘 안 했고 어제 성공이면 어제의 칭찬과 어제 한 줄", () => {
		const copy = { ...praise, text: "어제 칭찬" };
		expect(homeCardOf({ ...base, yesterday: yesterday({ result: "success", copy, note: "10분" }) })).toEqual({
			judgeDate: "2026-12-24",
			kind: "praise",
			title: "어제의 카드",
			copy,
			note: "10분",
			opened: false,
		});
	});

	it("열었는지는 보여줄 카드의 값을 따른다", () => {
		const opened = yesterday({ copy: roast, opened: true });
		expect(homeCardOf({ ...base, yesterday: opened })?.opened).toBe(true);
		expect(homeCardOf({ ...base, yesterday: yesterday({ result: "success", copy: praise, opened: true }) })?.opened).toBe(true);
		expect(homeCardOf({ ...base, todayDone: true, yesterday: opened })?.opened).toBe(false);
		expect(homeCardOf({ ...base, todayDone: true, todayOpened: true })?.opened).toBe(true);
	});

	it("어제 칭찬을 못 받았으면 지난 칭찬은 만들지 않아 카드가 없다", () => {
		expect(homeCardOf({ ...base, yesterday: yesterday({ result: "success" }) })).toBeNull();
	});

	it("참여 첫날 체크 전이면 카드가 없다", () => {
		expect(homeCardOf(base)).toBeNull();
	});
});

describe("shouldAutoOpen", () => {
	const cardKey = cardKeyOf({ kind: "roast", judgeDate: "2026-12-24" });
	const closed = { cardKey, shownKey: null, popupOpen: false, revealed: false };

	it("연 적 없는 카드는 들어왔을 때 띄운다", () => {
		expect(shouldAutoOpen(closed)).toBe(true);
	});

	it("이미 연 카드, 이미 떠 있는 팝업은 다시 띄우지 않는다", () => {
		expect(shouldAutoOpen({ ...closed, revealed: true })).toBe(false);
		expect(shouldAutoOpen({ ...closed, popupOpen: true })).toBe(false);
	});

	it("열지 않고 닫은 카드(저장소를 못 쓰면 연 카드도)는 같은 화면에서 다시 뜨지 않는다", () => {
		expect(shouldAutoOpen({ ...closed, shownKey: cardKey })).toBe(false);
	});

	it("띄운 뒤 다른 카드로 바뀌면 띄운다", () => {
		const today = cardKeyOf({ kind: "praise", judgeDate: "2026-12-25" });
		expect(shouldAutoOpen({ ...closed, cardKey: today, shownKey: cardKey })).toBe(true);
	});
});
