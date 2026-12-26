import { describe, expect, it } from "vitest";
import { shareGoalErrorMessage } from "./friends.ts";

describe("shareGoalErrorMessage", () => {
	it("목표 없음·그 밖", () => {
		expect(shareGoalErrorMessage("no_goal")).toBe("목표를 등록한 뒤에 공유할 수 있어요.");
		expect(shareGoalErrorMessage("network")).toBe("공유하지 못했어요. 잠시 뒤 다시 시도해 주세요.");
	});
});
