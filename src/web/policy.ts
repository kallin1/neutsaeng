/**
 * 개인정보처리방침 화면용 마크다운 해석. docs/privacy-policy.md 한 곳만 고치면 화면도 바뀌게 하려고,
 * 그 문서가 쓰는 문법(제목, 문단, 목록, 표, **굵게**, `코드`)만 읽는다. 의존성을 늘리지 않으려고 직접 쓴다.
 */

export type Inline = { kind: "text" | "bold" | "code"; text: string };

export type PolicyBlock =
	| { kind: "h1" | "h2"; text: string }
	| { kind: "p"; inlines: Inline[] }
	| { kind: "list"; items: Inline[][] }
	| { kind: "table"; head: Inline[][]; rows: Inline[][][] };

export function parseInline(text: string): Inline[] {
	const out: Inline[] = [];
	for (const part of text.split(/(\*\*[^*]+\*\*|`[^`]+`)/)) {
		if (part === "") continue;
		if (part.startsWith("**") && part.endsWith("**") && part.length > 4) out.push({ kind: "bold", text: part.slice(2, -2) });
		else if (part.startsWith("`") && part.endsWith("`") && part.length > 2) out.push({ kind: "code", text: part.slice(1, -1) });
		else out.push({ kind: "text", text: part });
	}
	return out;
}

function cells(line: string): Inline[][] {
	return line
		.trim()
		.replace(/^\||\|$/g, "")
		.split("|")
		.map((c) => parseInline(c.trim()));
}

const isDivider = (line: string) => /^\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?$/.test(line.trim());

export function parsePolicy(markdown: string): PolicyBlock[] {
	const blocks: PolicyBlock[] = [];
	// 빈 줄로 묶음을 나눈다. 인용(>)은 문서 관리용 메모라 화면에 내지 않는다.
	const groups = markdown
		.replace(/\r\n/g, "\n")
		.split(/\n\s*\n/)
		.map((g) => g.split("\n").filter((l) => l.trim() !== "" && !l.startsWith(">")))
		.filter((g) => g.length > 0);

	for (const lines of groups) {
		const first = lines[0]!;
		if (first.startsWith("## ")) blocks.push({ kind: "h2", text: first.slice(3).trim() });
		else if (first.startsWith("# ")) blocks.push({ kind: "h1", text: first.slice(2).trim() });
		else if (lines.every((l) => l.startsWith("- "))) blocks.push({ kind: "list", items: lines.map((l) => parseInline(l.slice(2).trim())) });
		else if (first.startsWith("|") && lines.length >= 2 && isDivider(lines[1]!)) {
			blocks.push({ kind: "table", head: cells(first), rows: lines.slice(2).map(cells) });
		} else blocks.push({ kind: "p", inlines: parseInline(lines.join(" ")) });
	}
	return blocks;
}
