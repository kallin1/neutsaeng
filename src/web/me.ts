/**
 * 홈 데이터 API 클라이언트. GET /api/me — 목표, 오늘 체크, 저장된 문구, 기록판, 어제 실패.
 */
import type { MeView } from "../shared/me.ts";
import { apiFetch } from "./session.ts";

export type MeResult = { ok: true; me: MeView } | { ok: false; error: string };

export async function fetchMeView(): Promise<MeResult> {
	try {
		const res = await apiFetch("/api/me");
		const body = (await res.json()) as Partial<MeView> & { error?: string };
		if (res.ok && body.user && body.today) return { ok: true, me: body as MeView };
		return { ok: false, error: body.error ?? "server" };
	} catch {
		return { ok: false, error: "network" };
	}
}
