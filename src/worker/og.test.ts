import { describe, expect, it } from "vitest";
import { escapeHtml, shareMetaOf, shareMetaTags } from "./og.ts";

describe("shareMetaOf", () => {
	it("제목에 사람과 목표가 보인다", () => {
		const meta = shareMetaOf({ displayName: "민지", goal: "하루 30분 운동", joinedDays: 6 });
		expect(meta.title).toBe("민지의 늦생: 하루 30분 운동");
		expect(meta.description).toBe("민지, 6일 동안 얼마나 해낼까? 2/3 이상과 미만 중 하나에 걸어 보세요.");
	});
});

describe("shareMetaTags", () => {
	it("og:title 과 og:description 태그를 만든다", () => {
		expect(shareMetaTags({ title: "민지의 늦생: 운동", description: "설명" })).toBe(
			'<meta property="og:title" content="민지의 늦생: 운동" /><meta property="og:description" content="설명" />',
		);
	});

	it("목표·이름 문구를 이스케이프해 태그를 깨지 못한다", () => {
		const tags = shareMetaTags(shareMetaOf({ displayName: `"><script>`, goal: `a" onload="x' & <b>`, joinedDays: 6 }));
		expect(tags).not.toMatch(/<script|<b>|" onload=/);
		expect(tags).toContain("&quot;&gt;&lt;script&gt;의 늦생: a&quot; onload=&quot;x&#39; &amp; &lt;b&gt;");
		expect(tags.match(/<meta /g)).toHaveLength(2);
	});
});

describe("escapeHtml", () => {
	it("& 를 먼저 바꿔 이중 이스케이프가 섞이지 않는다", () => {
		expect(escapeHtml("&lt;")).toBe("&amp;lt;");
	});
});
