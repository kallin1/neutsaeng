import { describe, expect, it } from "vitest";
import { FALLBACK_COPIES, pickFallback } from "./fallback.ts";
import { sameDayCopy, sameDayText } from "./sameDay.ts";

describe("sameDayText", () => {
	it.each([
		["어제 헬스장 결석, 졌지만 잘 쉬었다.", "오늘 헬스장 결석, 졌지만 잘 쉬었다."],
		["어제는 졌지만 잘 쉬었다.", "오늘은 졌지만 잘 쉬었다."],
		["어제를 새것 그대로 보존하셨네요.", "오늘을 새것 그대로 보존하셨네요."],
		["요가 매트가 어제도 김밥 행세를 했어요.", "요가 매트가 오늘도 김밥 행세를 했어요."],
		["어젠 쉬었더군.", "오늘은 쉬었더군."],
		["하마터면 피카소 될 뻔했다.", "하마터면 피카소 될 뻔했다."],
	])("%s → %s", (from, to) => {
		expect(sameDayText(from)).toBe(to);
	});

	it("오늘과 어제를 견주거나 어젯밤이 있으면 바꾸지 않는다", () => {
		expect(sameDayText("브로, 어제의 너는 오늘의 너를 믿었어.")).toBeNull();
		expect(sameDayText("어젯밤 책이 울었대요.")).toBeNull();
	});
});

describe("sameDayCopy", () => {
	it("짤 글자도 바꾸고 나머지 값은 그대로 둔다", () => {
		expect(sameDayCopy({ text: "어제 온 문자.", meme: { memeId: "chat-no-reply", top: "어제는 왜", bottom: "잘 살아" }, source: "spare" })).toEqual({
			text: "오늘 온 문자.",
			meme: { memeId: "chat-no-reply", top: "오늘은 왜", bottom: "잘 살아" },
			source: "spare",
		});
	});

	it("문구와 짤을 합쳐 오늘과 어제가 다 있으면 null", () => {
		expect(sameDayCopy({ text: "어제 온 문자.", meme: { memeId: "chat-no-reply", top: "오늘은 와?" } })).toBeNull();
	});
});

describe("pickFallback 그날 바로 보여주는 돌려까기", () => {
	it("어떤 seed 여도 어제라고 하지 않는다", () => {
		for (let seed = 0; seed < 40; seed++) expect(pickFallback("roast", seed, true)).not.toMatch(/어제|어젠/);
	});

	it("칭찬과 다음 날 돌려까기는 그대로다", () => {
		expect(pickFallback("praise", 3, true)).toBe(FALLBACK_COPIES.praise[3]);
		expect(pickFallback("roast", 3)).toBe(FALLBACK_COPIES.roast[3]);
	});
});
