import { describe, expect, it } from "vitest";
import type { FriendGoalView, FriendView } from "../shared/friends.ts";
import { friendBetLines, friendStatus, shareGoalErrorMessage } from "./friends.ts";

const goal: FriendGoalView = {
	shareId: "AbCdEfGhIjKlMnOpQr_-09",
	goal: { text: "운동", startDate: "2026-12-22", endDate: "2026-12-31" },
	results: { "2026-12-22": "success", "2026-12-23": "fail" },
	todayDone: false,
	myBet: null,
};

describe("friendStatus", () => {
	it("오늘 했으면 완료가 어제 실패보다 앞선다", () => {
		expect(friendStatus({ ...goal, todayDone: true }, "2026-12-24")).toEqual({ label: "오늘 완료", tone: "pink" });
	});
	it("어제 실패, 그 밖에는 아직", () => {
		expect(friendStatus(goal, "2026-12-24")).toEqual({ label: "어제 실패", tone: "orange" });
		expect(friendStatus(goal, "2026-12-23")).toEqual({ label: "오늘 아직", tone: "white" });
	});
	it("1/1 로 넘어가는 경계에서도 어제(12/31)를 본다", () => {
		const last = { ...goal, results: { "2026-12-31": "fail" as const } };
		expect(friendStatus(last, "2027-01-01")).toEqual({ label: "어제 실패", tone: "orange" });
	});
});

describe("friendBetLines", () => {
	it("서로 걸었으면 내가 건 것부터 둘 다", () => {
		expect(friendBetLines({ visible: { ...goal, myBet: "success" }, theirBet: "fail" })).toEqual([
			{ who: "내가 건 쪽", pick: "success" },
			{ who: "나에게 건 쪽", pick: "fail" },
		]);
	});
	it("목표를 못 보는 친구도 나에게 건 쪽은 보인다", () => {
		expect(friendBetLines({ visible: null, theirBet: "success" })).toEqual([{ who: "나에게 건 쪽", pick: "success" }]);
	});
	it("아무도 안 걸었으면 줄이 없다", () => {
		expect(friendBetLines({ visible: goal, theirBet: null })).toEqual([]);
	});
});

describe("shareGoalErrorMessage", () => {
	it("목표 없음·그 밖", () => {
		expect(shareGoalErrorMessage("no_goal")).toBe("목표를 등록한 뒤에 공유할 수 있어요.");
		expect(shareGoalErrorMessage("network")).toBe("공유하지 못했어요. 잠시 뒤 다시 시도해 주세요.");
	});
});
