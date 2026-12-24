import { describe, expect, it } from "vitest";
import { absoluteUrls, pickFontFaces } from "./cardImage.ts";

const korean = `@font-face {
  font-family: 'Noto Sans KR';
  font-style: normal;
  font-weight: 700;
  font-display: swap;
  src: url(https://fonts.gstatic.com/s/notosanskr/v1/a.woff2) format('woff2');
  unicode-range: U+f9ca-fa0b, U+ff03-ff05;
}`;
const latin = `@font-face {
  font-family: 'Noto Sans KR';
  font-style: normal;
  font-weight: 700;
  font-display: swap;
  src: url(https://fonts.gstatic.com/s/notosanskr/v1/b.woff2) format('woff2');
  unicode-range: U+0000-00FF, U+0131;
}`;
const display = `@font-face {
  font-family: 'Black Han Sans';
  font-style: normal;
  font-weight: 400;
  src: url(https://fonts.gstatic.com/s/blackhansans/v1/c.woff2) format('woff2');
}`;
const CSS = `/* [0] */\n${korean}\n/* latin */\n${latin}\n${display}\n`;

describe("pickFontFaces", () => {
	it("불러온 글꼴만 고른다(따옴표, 대소문자, 0 채움이 달라도 같은 글꼴)", () => {
		expect(
			pickFontFaces(CSS, [
				{ family: '"Noto Sans KR"', weight: "bold", style: "normal", unicodeRange: "U+F9CA-FA0B, U+FF03-FF05" },
				{ family: "Black Han Sans", weight: "400", style: "normal", unicodeRange: "U+0-10FFFF" },
			]),
		).toEqual([korean, display]);
	});

	it("굵기나 글자 범위가 다르면 고르지 않는다", () => {
		expect(pickFontFaces(CSS, [{ family: "Noto Sans KR", weight: "400", style: "normal", unicodeRange: "U+0-FF, U+131" }])).toEqual([]);
		expect(pickFontFaces(CSS, [{ family: "Noto Sans KR", weight: "700", style: "normal", unicodeRange: "U+0-FF, U+131" }])).toEqual([latin]);
	});
});

describe("absoluteUrls", () => {
	it("상대 경로 url() 을 스타일시트 주소 기준으로 바꾸고 절대 주소는 그대로 둔다", () => {
		const base = "https://cdn.jsdelivr.net/gh/o/p@1/dist/web/variable/x.min.css";
		expect(absoluteUrls("src:url(../../../packages/a.woff2) format('woff2')", base)).toBe(
			"src:url(https://cdn.jsdelivr.net/gh/o/p@1/packages/a.woff2) format('woff2')",
		);
		expect(absoluteUrls("src: url('https://fonts.gstatic.com/a.woff2')", base)).toBe("src: url('https://fonts.gstatic.com/a.woff2')");
	});
});
