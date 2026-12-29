import { describe, expect, it } from "vitest";
import { BET_RULE_CHANGED_AT, betErrorMessage, betPercents, betRuleText, betStatusNotice, bettorsTitle, betsOnMeTitle, isBetBeforeRuleChange, isMyResultDecided } from "./bet.ts";

describe("betRuleText", () => {
	it("2/3를 올림한 날 수", () => {
		expect(betRuleText(5)).toBe("참여일의 2/3 기준 - 5일 중 4일");
		expect(betRuleText(6)).toBe("참여일의 2/3 기준 - 6일 중 4일");
	});
});

describe("isBetBeforeRuleChange", () => {
	it("바뀐 시각 바로 전까지 건 베팅만", () => {
		expect(isBetBeforeRuleChange(BET_RULE_CHANGED_AT - 1)).toBe(true);
		expect(isBetBeforeRuleChange(BET_RULE_CHANGED_AT)).toBe(false);
		expect(isBetBeforeRuleChange(null)).toBe(false);
	});
});

describe("bettorsTitle", () => {
	it("건 친구가 있으면 두 쪽을 더한 수", () => {
		expect(bettorsTitle({ success: 2, fail: 1 }, true)).toBe("친구 3명이 걸었어요");
		expect(bettorsTitle({ success: 0, fail: 1 }, false)).toBe("친구 1명이 걸었어요");
	});
	it("없으면 마감 전에만 '아직'", () => {
		expect(bettorsTitle({ success: 0, fail: 0 }, true)).toBe("아직 아무도 안 걸었어요");
		expect(bettorsTitle({ success: 0, fail: 0 }, false)).toBe("아무도 안 걸었어요");
	});
});

describe("betsOnMeTitle", () => {
	it("건 친구가 있으면 마감과 상관없이 같다", () => {
		expect(betsOnMeTitle({ success: 0, fail: 1 }, true)).toBe("친구들은 내가 이만큼 할 거래요");
		expect(betsOnMeTitle({ success: 2, fail: 0 }, false)).toBe("친구들은 내가 이만큼 할 거래요");
	});
	it("없으면 마감 전에는 묻고, 마감 뒤에는 묻지 않는다", () => {
		expect(betsOnMeTitle({ success: 0, fail: 0 }, true)).toBe("친구들은 내가 얼마나 할 거래요?");
		expect(betsOnMeTitle({ success: 0, fail: 0 }, false)).toBe("친구들의 베팅");
	});
});

describe("betPercents", () => {
	it("합이 100", () => {
		expect(betPercents({ success: 1, fail: 2 })).toEqual({ success: 33, fail: 67 });
		expect(betPercents({ success: 5, fail: 3 })).toEqual({ success: 63, fail: 37 });
	});
	it("아무도 안 걸었으면 0", () => {
		expect(betPercents({ success: 0, fail: 0 })).toEqual({ success: 0, fail: 0 });
	});
});

describe("betErrorMessage", () => {
	it("자기 목표·없는 목표·그 밖", () => {
		expect(betErrorMessage("own_goal")).toBe("내 목표에는 걸 수 없어요.");
		expect(betErrorMessage("not_found")).toBe("이 목표는 이제 없어요.");
		expect(betErrorMessage("network")).toBe("걸지 못했어요. 잠시 뒤 다시 시도해 주세요.");
	});
});

describe("isMyResultDecided", () => {
	const goal = { startDate: "2026-12-26", endDate: "2026-12-31" }; // 6일, 4일 이상이면 성공
	const day = { today: "2026-12-28", todayCheck: null, todayFailed: false };
	const results = { "2026-12-26": "fail", "2026-12-27": "fail" } as const;
	it("오늘 남긴 실패까지 세어 2/3를 채울 수 없으면 정해졌다", () => {
		expect(isMyResultDecided({ ...day, results }, goal)).toBe(false);
		expect(isMyResultDecided({ ...day, results, todayFailed: true }, goal)).toBe(true);
	});
	it("오늘 체크로 2/3를 채우면 정해졌다", () => {
		const done = { "2026-12-26": "success", "2026-12-27": "success", "2026-12-28": "success" } as const;
		const today = { ...day, today: "2026-12-29", results: done };
		expect(isMyResultDecided(today, goal)).toBe(false);
		expect(isMyResultDecided({ ...today, todayCheck: { judgeDate: today.today, note: null, checkedAt: 1 } }, goal)).toBe(true);
	});
});

describe("betStatusNotice", () => {
	it("결과가 정해지기 전, 정해진 뒤, 시즌이 끝난 뒤, 참여 1일", () => {
		expect(betStatusNotice({ open: true, decided: false, joinedDays: 6 }).title).toBe("지금 걸 수 있어요");
		expect(betStatusNotice({ open: true, decided: true, joinedDays: 6 })).toEqual({ title: "결과 확정됨", text: "1/1 새벽 4시까지 계속 걸 수 있어요." });
		expect(betStatusNotice({ open: false, decided: true, joinedDays: 6 })).toEqual({ title: "결과 확정됨", text: "결과는 1/1에 확인하세요." });
		expect(betStatusNotice({ open: false, decided: true, joinedDays: 1 }).title).toBe("베팅이 없어요");
	});
});
