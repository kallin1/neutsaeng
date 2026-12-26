/**
 * 친구 목록·목표 공유 API 클라이언트와 화면 표기
 * - GET /api/friends — 내가 목표를 볼 수 있는 사람과 나에게 베팅한 사람
 * - POST /api/reveals — 친구에게 내 목표 공유(거둘 수 없음)
 */
import type { BetPick } from "../shared/bet.ts";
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

export interface FriendBetLine {
	/** 누가 누구에게 걸었는지 */
	who: string;
	pick: BetPick;
}

/** 목표 아래 베팅 줄. 건 쪽만, 내가 친구에게 건 것부터. 고치기 전 목표에 건 베팅은 서버가 뺀다 */
export function friendBetLines(friend: Pick<FriendView, "visible" | "theirBet">): FriendBetLine[] {
	const lines: FriendBetLine[] = [];
	if (friend.visible?.myBet) lines.push({ who: "내가 건 쪽", pick: friend.visible.myBet });
	if (friend.theirBet) lines.push({ who: "나에게 건 쪽", pick: friend.theirBet });
	return lines;
}

export type StatusTone = "white" | "pink" | "orange";

/** 이름 옆 상태 칩. 오늘 했으면 완료, 어제 실패면 그것, 아니면 아직. */
export function friendStatus(goal: FriendGoalView, today: string): { label: string; tone: StatusTone } {
	if (goal.todayDone) return { label: "오늘 완료", tone: "pink" };
	if (goal.results[addDays(today, -1)] === "fail") return { label: "어제 실패", tone: "orange" };
	return { label: "오늘 아직", tone: "white" };
}
