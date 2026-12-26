import { describe, expect, it } from "vitest";
import { betPhrase } from "../shared/bet.ts";
import { BET_RULE_CHANGED_AT, betDeadlineDayNumber, betDeadlineNotice, betDeadlineText, betErrorMessage, betPercents, betRuleText, betSummary, bettorsTitle, betsOnMeTitle, isBetBeforeRuleChange } from "./bet.ts";

describe("betDeadlineText", () => {
	it("마감일 다음 날 새벽 4시, 12/31 은 1/1", () => {
		expect(betDeadlineText("2026-12-26")).toBe("12/27 새벽 4시");
		expect(betDeadlineText("2026-12-31")).toBe("1/1 새벽 4시");
	});
});

describe("betDeadlineDayNumber", () => {
	it("시작일이 1일째", () => {
		expect(betDeadlineDayNumber("2026-12-22", "2026-12-26")).toBe(5);
		expect(betDeadlineDayNumber("2026-12-22", "2026-12-22")).toBe(1);
	});
});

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

describe("betSummary", () => {
	const text = (success: number, fail: number) => {
		const s = betSummary({ success, fail });
		return s && s.before + s.count + s.middle + betPhrase(s.pick, 6) + s.after;
	};
	it("양쪽 다 있으면 미만이 더 많아도 이상 쪽을 말한다", () => {
		expect(text(2, 1)).toBe("3명 중 2명이 4일 이상 한다에 걸었어요");
		expect(text(1, 2)).toBe("3명 중 1명이 4일 이상 한다에 걸었어요");
		expect(text(1, 1)).toBe("2명 중 1명이 4일 이상 한다에 걸었어요");
	});
	it("강조할 사람 수는 전체가 아니라 말하는 쪽", () => {
		expect(betSummary({ success: 2, fail: 1 })?.count).toBe("2명");
		expect(betSummary({ success: 0, fail: 3 })?.count).toBe("3명");
		expect(betSummary({ success: 0, fail: 1 })?.count).toBe("1명");
	});
	it("한쪽만 있으면 모두", () => {
		expect(text(3, 0)).toBe("3명 모두 4일 이상 한다에 걸었어요");
		expect(text(0, 3)).toBe("3명 모두 4일 이상은 못\u00a0한다에 걸었어요");
	});
	it("1명뿐이면 '모두'를 쓰지 않는다", () => {
		expect(text(1, 0)).toBe("1명이 4일 이상 한다에 걸었어요");
		expect(text(0, 1)).toBe("1명이 4일 이상은 못\u00a0한다에 걸었어요");
	});
	it("아무도 안 걸었으면 없다", () => {
		expect(text(0, 0)).toBeNull();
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

describe("betDeadlineNotice", () => {
	const period = { startDate: "2026-12-26", betDeadlineDate: "2026-12-28" };
	it("마감 전, 마감 뒤, 베팅 없음", () => {
		expect(betDeadlineNotice({ open: true, today: "2026-12-26", ...period })).toEqual({
			title: "베팅은 12/29 새벽 4시에 마감돼요",
			text: "내 3일째 판정까지 친구들이 걸거나 바꿀 수 있어요.",
		});
		expect(betDeadlineNotice({ open: false, today: "2026-12-29", ...period })).toEqual({
			title: "베팅은 마감됐어요",
			text: "내 3일째 판정(12/29 새벽 4시)까지만 걸 수 있었어요.",
		});
		expect(betDeadlineNotice({ open: false, today: "2026-12-31", startDate: "2026-12-31", betDeadlineDate: null }).title).toBe("베팅이 없어요");
	});
	it("마감일보다 일찍 닫혔으면 마감 시각도 어느 쪽인지도 말하지 않는다", () => {
		expect(betDeadlineNotice({ open: false, today: "2026-12-28", ...period })).toEqual({ title: "베팅은 마감됐어요", text: "결과는 1/1에 확인하세요." });
	});
});
