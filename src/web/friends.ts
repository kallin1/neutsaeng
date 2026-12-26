/**
 * 친구 목록·목표 공유 API 클라이언트와 화면 표기
 * - GET /api/friends — 내가 목표를 볼 수 있는 사람과 나에게 베팅한 사람
 * - POST /api/reveals — 친구에게 내 목표 공유(거둘 수 없음)
 */
import type { FriendsView } from "../shared/friends.ts";
import { apiFetch } from "./session.ts";

export type FriendsResult = { ok: true; view: FriendsView } | { ok: false; error: string };

export async function fetchFriends(): Promise<FriendsResult> {
	try {
		const res = await apiFetch("/api/friends");
		const body = (await res.json().catch(() => ({}))) as Partial<FriendsView> & { error?: string };
		if (res.ok && body.today && body.friends) return { ok: true, view: { today: body.today, friends: body.friends } };
		return { ok: false, error: body.error ?? "server" };
	} catch {
		return { ok: false, error: "network" };
	}
}

export type ShareGoalResult = { ok: true } | { ok: false; error: string };

/** 한 친구가 내 링크 없이도 내 목표를 보게 한다. 이미 볼 수 있는 친구면 아무 일도 없이 성공이다. */
export async function shareGoalWith(userId: string): Promise<ShareGoalResult> {
	try {
		const res = await apiFetch("/api/reveals", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ userIds: [userId] }),
		});
		const body = (await res.json().catch(() => ({}))) as Partial<{ revealed: number; error: string }>;
		if (res.ok && typeof body.revealed === "number") return { ok: true };
		return { ok: false, error: body.error ?? "server" };
	} catch {
		return { ok: false, error: "network" };
	}
}

export function shareGoalErrorMessage(error: string): string {
	switch (error) {
		case "no_goal":
			return "목표를 등록한 뒤에 공유할 수 있어요.";
		case "unauthorized":
			return "다시 로그인해 주세요.";
		default:
			return "공유하지 못했어요. 잠시 뒤 다시 시도해 주세요.";
	}
}
