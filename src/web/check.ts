/**
 * 체크 API 클라이언트. POST /api/check — 오늘 체크 저장(한 줄 기록 선택).
 * POST /api/fail — 오늘은 실패라고 남기기. 둘 다 되돌릴 수 없고 하루에 하나만 된다.
 */
import type { CheckView } from "../shared/check.ts";
import { apiFetch } from "./session.ts";

export type CheckResult = { ok: true; created: boolean; check: CheckView } | { ok: false; error: string };

export async function saveCheck(note: string): Promise<CheckResult> {
	try {
		const res = await apiFetch("/api/check", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify(note ? { note } : {}),
		});
		const body = (await res.json()) as Partial<{ created: boolean; check: CheckView; error: string }>;
		if (res.ok && body.check) return { ok: true, created: body.created ?? false, check: body.check };
		return { ok: false, error: body.error ?? "server" };
	} catch {
		return { ok: false, error: "network" };
	}
}

export type FailResult = { ok: true } | { ok: false; error: string };

export async function saveFail(): Promise<FailResult> {
	try {
		const res = await apiFetch("/api/fail", { method: "POST" });
		if (res.ok) return { ok: true };
		const body = (await res.json().catch(() => ({}))) as { error?: string };
		return { ok: false, error: body.error ?? "server" };
	} catch {
		return { ok: false, error: "network" };
	}
}

/** 저장하지 못했을 때의 안내 */
export function checkErrorMessage(error: string): string {
	switch (error) {
		case "bad_note":
			return "한 줄 기록은 40자까지 적을 수 있어요.";
		case "no_goal":
			return "목표를 먼저 정해 주세요.";
		case "not_in_period":
			return "올해 참여 기간이 끝났어요.";
		case "already_failed":
			return "오늘은 이미 실패로 기록했어요. 새로고침해 주세요.";
		case "already_checked":
			return "오늘은 이미 목표를 달성했어요. 새로고침해 주세요.";
		case "unauthorized":
			return "다시 로그인해 주세요.";
		default:
			return "기록을 저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.";
	}
}
