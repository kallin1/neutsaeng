import { expect, it } from "vitest";
import { askText } from "./askFriends.ts";

it("보내는 말에 목표와 참여 일수가 보인다", () => {
	expect(askText({ text: "하루 30분 운동", startDate: "2026-12-27", endDate: "2026-12-31" })).toBe("내 목표: 하루 30분 운동. 5일 동안 얼마나 해낼지 걸어 봐!");
});
