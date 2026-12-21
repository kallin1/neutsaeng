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

export type NameResult = { ok: true; displayName: string } | { ok: false; error: string };

/** 친구에게 보일 이름 변경(PATCH /api/me) */
export async function updateDisplayName(displayName: string): Promise<NameResult> {
	try {
		const res = await apiFetch("/api/me", {
			method: "PATCH",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ displayName }),
		});
		const body = (await res.json()) as Partial<{ user: { displayName: string }; error: string }>;
		if (res.ok && body.user) return { ok: true, displayName: body.user.displayName };
		return { ok: false, error: body.error ?? "server" };
	} catch {
		return { ok: false, error: "network" };
	}
}

/** 이름을 저장하지 못했을 때의 안내 */
export function nameErrorMessage(error: string): string {
	switch (error) {
		case "bad_name":
			return "이름을 1~10자로 적어 주세요.";
		case "blocked_name":
			return "이 이름은 쓸 수 없어요. 다른 이름으로 적어 주세요.";
		case "unauthorized":
			return "다시 로그인해 주세요.";
		default:
			return "이름을 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.";
	}
}
