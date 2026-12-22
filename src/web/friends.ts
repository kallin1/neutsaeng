/**
 * 친구 목록·목표 공개 API 클라이언트와 화면 표기
 * - GET /api/friends — 내가 목표를 볼 수 있는 사람과 나에게 베팅한 사람
 * - POST /api/reveals — 고른 사람에게 내 목표 공개(거둘 수 없음)
 */
import { addDays } from "../shared/day.ts";
import type { FriendGoalView, FriendsView, FriendView } from "../shared/friends.ts";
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

export type RevealResult = { ok: true; revealed: number } | { ok: false; error: string };

export async function revealGoal(userIds: readonly string[]): Promise<RevealResult> {
	try {
		const res = await apiFetch("/api/reveals", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ userIds }),
		});
		const body = (await res.json().catch(() => ({}))) as Partial<{ revealed: number; error: string }>;
		if (res.ok && typeof body.revealed === "number") return { ok: true, revealed: body.revealed };
		return { ok: false, error: body.error ?? "server" };
	} catch {
		return { ok: false, error: "network" };
	}
}

export function revealErrorMessage(error: string): string {
	switch (error) {
		case "no_goal":
			return "목표를 등록한 뒤에 보여 줄 수 있어요.";
		case "unauthorized":
			return "다시 로그인해 주세요.";
		default:
			return "보여 주지 못했어요. 잠시 뒤 다시 시도해 주세요.";
	}
}

/** 목표 공개를 고를 수 있는 사람(아직 내 목표를 못 보는 사람)이 있는지 */
export function hasRevealCandidates(friends: readonly FriendView[]): boolean {
	return friends.some((f) => !f.canSeeMyGoal);
}

export type StatusTone = "white" | "pink" | "orange";

/** 이름 옆 상태 칩. 오늘 했으면 완료, 어제 실패면 그것, 아니면 아직. */
export function friendStatus(goal: FriendGoalView, today: string): { label: string; tone: StatusTone } {
	if (goal.todayDone) return { label: "오늘 완료", tone: "pink" };
	if (goal.results[addDays(today, -1)] === "fail") return { label: "어제 실패", tone: "orange" };
	return { label: "오늘 아직", tone: "white" };
}
