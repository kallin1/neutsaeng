import { describe, expect, it } from "vitest";
import md from "../../docs/privacy-policy.md?raw";
import { parseInline, parsePolicy } from "./policy.ts";

describe("parseInline", () => {
	it("굵게와 코드를 나눈다", () => {
		expect(parseInline("**내 계정 → 탈퇴하기**를 누르면 `ns_at` 삭제")).toEqual([
			{ kind: "bold", text: "내 계정 → 탈퇴하기" },
			{ kind: "text", text: "를 누르면 " },
			{ kind: "code", text: "ns_at" },
			{ kind: "text", text: " 삭제" },
		]);
	});
});

describe("parsePolicy", () => {
	it("제목, 문단, 목록, 표를 읽고 인용은 뺀다", () => {
		const md = ["# 제목", "> 메모", "", "## 1. 목적", "", "첫 줄", "둘째 줄", "", "- 가", "- **나**", "", "| 이름 | 기간 |", "| --- | --- |", "| `ns_at` | 15분 |"].join("\r\n");
		expect(parsePolicy(md)).toEqual([
			{ kind: "h1", text: "제목" },
			{ kind: "h2", text: "1. 목적" },
			{ kind: "p", inlines: [{ kind: "text", text: "첫 줄 둘째 줄" }] },
			{ kind: "list", items: [[{ kind: "text", text: "가" }], [{ kind: "bold", text: "나" }]] },
			{
				kind: "table",
				head: [[{ kind: "text", text: "이름" }], [{ kind: "text", text: "기간" }]],
				rows: [[[{ kind: "code", text: "ns_at" }], [{ kind: "text", text: "15분" }]]],
			},
		]);
	});

	it("실제 처리방침에 정하지 않은 값([ ])과 초안 표시가 남아 있지 않다", () => {
		expect(md).not.toMatch(/`\[[^\]]*\]`|초안/);
		const blocks = parsePolicy(md);
		expect(blocks[0]).toEqual({ kind: "h1", text: "늦생 개인정보처리방침" });
		expect(blocks.filter((b) => b.kind === "h2")).toHaveLength(11);
	});
});
