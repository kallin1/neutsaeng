/**
 * 홈 데이터 API 클라이언트. GET /api/home — 목표, 오늘 체크, 저장된 문구, 기록판, 어제 실패, 2/3 이상과 미만 베팅 수.
 */
import type { HomeView } from "../shared/home.ts";
import { apiFetch, takeEntryHome } from "./session.ts";

export type HomeResult = { ok: true; home: HomeView } | { ok: false; error: string };

export async function fetchHome(): Promise<HomeResult> {
	const entered = takeEntryHome();
	if (entered) return { ok: true, home: entered };
	try {
		const res = await apiFetch("/api/home");
		const body = (await res.json()) as Partial<HomeView> & { error?: string };
		if (res.ok && body.today) return { ok: true, home: body as HomeView };
		return { ok: false, error: body.error ?? "server" };
	} catch {
		return { ok: false, error: "network" };
	}
}
