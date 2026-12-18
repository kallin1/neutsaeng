import { describe, expect, it } from "vitest";
import { TONE_EXAMPLES } from "./examples.ts";
import { FALLBACK_COPIES } from "./fallback.ts";
import { isCaptionAllowed, isCopyTextAllowed, isDangerousGoal, isInputAllowed } from "./filter.ts";
import { readModeration, readOutputText } from "./openai.ts";
import { resultComment } from "./result.ts";

describe("금칙어 검사", () => {
	it("띄어쓰기·기호로 피해도 잡는다", () => {
		expect(isInputAllowed("아 씨.발")).toBe(false);
		expect(isInputAllowed("병 신")).toBe(false);
	});

	it("정상 입력과 예외 단어는 통과", () => {
		expect(isInputAllowed("하루 30분 운동", undefined, "오늘이 시발점")).toBe(true);
	});

	it("위험한 목표를 잡고, 간헐적 단식 같은 일반 목표는 통과", () => {
		expect(isDangerousGoal("일주일 굶기")).toBe(true);
		expect(isDangerousGoal("간헐적 단식 16시간")).toBe(false);
	});

	it("출력: 빈 문구·60자 초과·서비스 금지어는 탈락, 연속 6일째는 통과", () => {
		expect(isCopyTextAllowed("  ")).toBe(false);
		expect(isCopyTextAllowed("가".repeat(60))).toBe(true);
		expect(isCopyTextAllowed("가".repeat(61))).toBe(false);
		expect(isCopyTextAllowed("환급은 없어요")).toBe(false);
		expect(isCopyTextAllowed("연속 6일째, 대단해요")).toBe(true);
	});

	it("자막은 20자 이하", () => {
		expect(isCaptionAllowed("")).toBe(true);
		expect(isCaptionAllowed("가".repeat(21))).toBe(false);
	});

	it("공용 문구와 톤 예시는 모두 출력 검사를 통과한다", () => {
		for (const t of [...FALLBACK_COPIES.praise, ...FALLBACK_COPIES.roast]) expect(isCopyTextAllowed(t), t).toBe(true);
		for (const t of [...TONE_EXAMPLES.praise, ...TONE_EXAMPLES.roast]) expect(isCopyTextAllowed(t), t).toBe(true);
	});
});

describe("OpenAI 응답 읽기", () => {
	it("검사 결과: 양쪽 다 있어야 하고, 오류면 없는 것으로 본다", () => {
		expect(readModeration({ moderation: { input: { flagged: false }, output: { flagged: true } } })).toEqual({
			inputFlagged: false,
			outputFlagged: true,
		});
		expect(readModeration({})).toBe("missing");
		expect(readModeration({ moderation: { input: { flagged: false } } })).toBe("missing");
		expect(readModeration({ moderation: { input: { type: "error" }, output: { flagged: false } } })).toBe("missing");
	});

	it("출력 글: message 의 output_text 만 읽고 거절은 없음으로 본다", () => {
		const body = {
			output: [
				{ type: "reasoning", content: [] },
				{ type: "message", content: [{ type: "output_text", text: "{}" }] },
			],
		};
		expect(readOutputText(body)).toBe("{}");
		expect(readOutputText({ output: [{ type: "message", content: [{ type: "refusal", refusal: "no" }] }] })).toBe(
			undefined,
		);
		expect(readOutputText(null)).toBe(undefined);
	});
});

describe("resultComment", () => {
	it("기획서 예시: 9/10 은 하루 빠진 건 못 본 척", () => {
		expect(resultComment(9, 10)).toBe("하루 빠진 건 못 본 척할게요. 이번만.");
	});

	it("빠진 날 없음: 짧은 참여와 긴 참여를 나눈다", () => {
		expect(resultComment(10, 10)).toContain("하루도 안 빠졌다고요");
		expect(resultComment(2, 2)).toContain("짧고 굵게");
	});

	it("실패: 0일 / 절반 이상 / 절반 미만", () => {
		expect(resultComment(0, 10)).toContain("쉬는 게 목표");
		expect(resultComment(5, 10)).toContain("절반은 넘겼어요");
		expect(resultComment(1, 2)).toContain("절반은 넘겼어요");
		expect(resultComment(3, 10)).toContain("0이 아니라는 게");
	});

	it("총평도 60자 이하이고 출력 검사를 통과한다", () => {
		for (let joined = 1; joined <= 10; joined++) {
			for (let s = 0; s <= joined; s++) expect(isCopyTextAllowed(resultComment(s, joined))).toBe(true);
		}
	});
});
