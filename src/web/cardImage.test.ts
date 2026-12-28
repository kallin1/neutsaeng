import { describe, expect, it } from "vitest";
import { absoluteUrls, autoSizeProps, dataUrlToBlob, inlineUrls, pickFontFaces, sameTags, xmlSafe } from "./cardImage.ts";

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
		const base = "https://example.com/fonts/pretendard-1.3.9/x.css";
		expect(absoluteUrls("src: url(woff2-dynamic-subset/a.woff2) format('woff2')", base)).toBe(
			"src: url(https://example.com/fonts/pretendard-1.3.9/woff2-dynamic-subset/a.woff2) format('woff2')",
		);
		expect(absoluteUrls("src: url('https://example.com/a.woff2')", base)).toBe("src: url('https://example.com/a.woff2')");
	});
});

describe("inlineUrls", () => {
	it.each(["http://localhost:5173", "https://example.com"])("%s 의 글꼴 파일을 data URL 로 바꾼다", async (origin) => {
		const block = `@font-face { src: url(${origin}/fonts/latin-1/a.woff2) format("woff2"); }`;
		expect(await inlineUrls(block, async (url) => `data:${new URL(url).pathname}`)).toBe(
			'@font-face { src: url(data:/fonts/latin-1/a.woff2) format("woff2"); }',
		);
	});
});

describe("autoSizeProps", () => {
	const propsOf = (style: Record<string, string>) => autoSizeProps((prop) => style[prop]);

	it("정하지 않은 크기만 고른다", () => {
		expect(propsOf({ width: "auto", height: "auto" })).toEqual(["width", "inline-size", "height", "block-size"]);
		expect(propsOf({ width: "38px", height: "auto" })).toEqual(["height", "block-size"]);
		expect(propsOf({ width: "auto", height: "42px" })).toEqual(["width", "inline-size"]);
		expect(propsOf({ width: "20px", height: "100%" })).toEqual([]);
	});

	it("정하지 않은 격자 줄만 고른다", () => {
		expect(propsOf({ "grid-template-columns": "minmax(0px, 1fr)", "grid-template-rows": "none" })).toEqual(["grid-template-rows"]);
	});

	it("값을 알 수 없으면 고르지 않는다", () => {
		expect(propsOf({})).toEqual([]);
	});
});

describe("sameTags", () => {
	const tags = (...names: string[]) => names.map((tagName) => ({ tagName }));

	it("요소 수와 순서가 같을 때만 짝을 짓는다", () => {
		expect(sameTags(tags("DIV", "SPAN"), tags("DIV", "SPAN"))).toBe(true);
		expect(sameTags(tags("DIV", "SPAN"), tags("DIV"))).toBe(false);
		expect(sameTags(tags("DIV", "SPAN"), tags("SPAN", "DIV"))).toBe(false);
	});
});

describe("xmlSafe", () => {
	it("XML 에 못 넣는 글자만 지우고 한글, 이모지, 줄바꿈은 둔다", () => {
		expect(xmlSafe("가\u0000나\u000b다\ud83d라")).toBe("가나다라");
		expect(xmlSafe("늦생 👏\n\t끝")).toBe("늦생 👏\n\t끝");
	});
});

describe("dataUrlToBlob", () => {
	it("바이트와 형식을 그대로 옮긴다", async () => {
		const blob = dataUrlToBlob(`data:image/png;base64,${btoa("\x89PNG\x00\xff")}`);
		expect(blob.type).toBe("image/png");
		expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual([0x89, 0x50, 0x4e, 0x47, 0, 0xff]);
	});
});
