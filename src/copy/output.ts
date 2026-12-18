import { isCaptionAllowed, isCopyTextAllowed } from "./filter.ts";
import type { CopyText, MemeOption } from "./types.ts";

/** 문구 하나의 JSON 스키마(structured outputs strict: 모든 키 required, 선택값은 null) */
const COPY_ITEM_SCHEMA = {
	type: "object",
	additionalProperties: false,
	required: ["text", "meme"],
	properties: {
		text: { type: "string" },
		meme: {
			anyOf: [
				{
					type: "object",
					additionalProperties: false,
					required: ["memeId", "top", "bottom"],
					properties: { memeId: { type: "string" }, top: { type: "string" }, bottom: { type: "string" } },
				},
				{ type: "null" },
			],
		},
	},
} as const;

export const REALTIME_SCHEMA = { name: "neutsaeng_copy", schema: COPY_ITEM_SCHEMA };

/** 사전 생성: 그날의 칭찬과 돌려까기 둘 다 */
export const PREGEN_SCHEMA = {
	name: "neutsaeng_pregen_copies",
	schema: {
		type: "object",
		additionalProperties: false,
		required: ["praise", "roast"],
		properties: { praise: COPY_ITEM_SCHEMA, roast: COPY_ITEM_SCHEMA },
	},
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/**
 * AI 가 준 문구 하나를 검사해 CopyText 로 바꾼다. 문구가 검사에 걸리면 undefined.
 * 짤은 목록에 없는 id 이거나 자막이 검사에 걸리면 짤만 빼고 문구는 살린다.
 */
export function parseCopyItem(value: unknown, memes?: readonly MemeOption[]): CopyText | undefined {
	if (!isRecord(value) || typeof value.text !== "string") return undefined;
	const text = value.text.trim();
	if (!isCopyTextAllowed(text)) return undefined;
	const meme = parseMeme(value.meme, memes);
	return meme ? { text, meme } : { text };
}

function parseMeme(value: unknown, memes?: readonly MemeOption[]): CopyText["meme"] {
	if (!isRecord(value) || typeof value.memeId !== "string") return undefined;
	if (!memes?.some((m) => m.id === value.memeId)) return undefined;
	const top = typeof value.top === "string" ? value.top.trim() : "";
	const bottom = typeof value.bottom === "string" ? value.bottom.trim() : "";
	if (!isCaptionAllowed(top) || !isCaptionAllowed(bottom)) return undefined;
	return { memeId: value.memeId, ...(top ? { top } : {}), ...(bottom ? { bottom } : {}) };
}
