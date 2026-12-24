import { describe, expect, it } from "vitest";
import type { YesterdayView } from "../shared/home.ts";
import { homeCardOf } from "./homeCard.ts";

const praise = { kind: "praise", text: "오늘 칭찬", source: "ai" } as const;
const roast = { kind: "roast", text: "어제 돌려까기", source: "spare" } as const;
const base = { today: "2026-12-25", todayDone: false, todayNote: "", todayCopy: null, yesterday: null };
const yesterday = (v: Partial<YesterdayView>): YesterdayView => ({
	judgeDate: "2026-12-24",
	result: "fail",
	copy: null,
	note: null,
	...v,
});

describe("homeCardOf", () => {
	it("오늘 체크했으면 어제 결과와 상관없이 오늘의 칭찬", () => {
		expect(
			homeCardOf({ ...base, todayDone: true, todayNote: "20분", todayCopy: praise, yesterday: yesterday({ copy: roast }) }),
		).toEqual({ judgeDate: "2026-12-25", kind: "praise", title: "오늘의 카드", copy: praise, note: "20분" });
	});

	it("오늘 칭찬을 아직 못 받았으면 copy null", () => {
		expect(homeCardOf({ ...base, todayDone: true })?.copy).toBeNull();
	});

	it("오늘 안 했고 어제 실패면 어제의 돌려까기(아직 없으면 copy null)", () => {
		expect(homeCardOf({ ...base, yesterday: yesterday({ copy: roast }) })).toEqual({
			judgeDate: "2026-12-24",
			kind: "roast",
			title: "어제의 카드",
			copy: roast,
			note: null,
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
		});
	});

	it("어제 칭찬을 못 받았으면 지난 칭찬은 만들지 않아 카드가 없다", () => {
		expect(homeCardOf({ ...base, yesterday: yesterday({ result: "success" }) })).toBeNull();
	});

	it("참여 첫날 체크 전이면 카드가 없다", () => {
		expect(homeCardOf(base)).toBeNull();
	});
});
