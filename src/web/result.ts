/**
 * 시즌 결과 API 클라이언트와 결과 카드 표기. GET /api/result
 */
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

/** 시즌 성공이고 성공에 건 친구가 있을 때만 적중 줄을 보여 준다 */
export function correctBetsText(result: SeasonResult): string | null {
	if (!result.success || result.betCounts.success === 0) return null;
	return `성공에 건 친구 ${result.correctBets}명 적중`;
}
