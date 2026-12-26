/**
 * 시즌 결과 API 클라이언트와 결과 카드 표기. GET /api/result
 */
import { betLabel } from "../shared/bet.ts";
import type { ResultView, SeasonResult } from "../shared/result.ts";
import { apiFetch } from "./session.ts";

export type ResultResult = { ok: true; view: ResultView } | { ok: false; error: string };

export async function fetchResult(): Promise<ResultResult> {
	try {
		const res = await apiFetch("/api/result");
		const body = (await res.json().catch(() => ({}))) as Partial<ResultView> & { error?: string };
		if (res.ok && (body.status === "pending" || body.status === "ready")) return { ok: true, view: body as ResultView };
		return { ok: false, error: body.error ?? "server" };
	} catch {
		return { ok: false, error: "network" };
	}
}

/** 50% 이상 해냈고 그쪽에 건 친구가 있을 때만 적중 줄을 보여 준다 */
export function correctBetsText(result: SeasonResult): string | null {
	if (!result.success || result.betCounts.success === 0) return null;
	return `${betLabel("success")}에 건 친구 ${result.correctBets}명 적중`;
}

/** 이름을 다 더한 길이가 이만큼을 넘으면 뒤 이름은 "외 N명"으로 돌려 한 줄에 맞춘다 */
const NAMES_MAX_LENGTH = 9;

/** 50% 이상에 건 친구 이름 한 줄. 맞았으면 맞힌 친구, 아니면 믿어 준 친구로 부른다. 공유 이미지에는 넣지 않고 본인 화면에만 보여 준다 */
export function supportersLine(result: SeasonResult): { emoji: string; text: string } | null {
	const [first, ...others] = result.supporterNames;
	if (first === undefined) return null;
	const shown = [first];
	let length = first.length;
	for (const name of others) {
		length += name.length;
		if (length > NAMES_MAX_LENGTH) break;
		shown.push(name);
	}
	const rest = result.betCounts.success - shown.length;
	const who = `${shown.join(", ")}${rest > 0 ? ` 외 ${rest}명이` : " 님이"}`;
	return result.success ? { emoji: "🎯", text: `${who} 맞혔어요` } : { emoji: "🧡", text: `${who} 끝까지 믿어 줬어요` };
}
