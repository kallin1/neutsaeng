/**
 * 목표 API 클라이언트. 조회는 GET, 등록은 POST, 수정은 PUT /api/goal.
 */
import type { GoalView } from "../shared/goal.ts";
import { apiFetch } from "./session.ts";

export type GoalResult = { ok: true; goal: GoalView } | { ok: false; error: string };

/** 내 목표. 목표가 없으면 error 가 "no_goal". */
export async function fetchGoal(): Promise<GoalResult> {
	try {
		return toResult(await apiFetch("/api/goal"));
	} catch {
		return { ok: false, error: "network" };
	}
}

export async function saveGoal(method: "POST" | "PUT", text: string): Promise<GoalResult> {
	try {
		const res = await apiFetch("/api/goal", {
			method,
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ text }),
		});
		return toResult(res);
	} catch {
		return { ok: false, error: "network" };
	}
}

async function toResult(res: Response): Promise<GoalResult> {
	const body = (await res.json()) as Partial<{ goal: GoalView; error: string }>;
	if (res.ok && body.goal) return { ok: true, goal: body.goal };
	return { ok: false, error: body.error ?? "server" };
}

/** 저장하지 못했을 때의 안내 */
export function goalErrorMessage(error: string): string {
	switch (error) {
		case "bad_goal":
			return "목표를 1~20자로 적어 주세요.";
		case "dangerous_goal":
			// TODO: 도움 안내 문구가 정해지면 바꾼다.
			return "이 목표는 등록할 수 없어요.";
		case "season_over":
			return "올해 참여 기간이 끝났어요.";
		case "edit_not_allowed":
			return "오늘은 목표를 고칠 수 없어요.";
		case "already_edited":
			return "목표는 한 번만 고칠 수 있어요.";
		case "same_goal":
			return "지금 목표와 같아요.";
		case "edit_conflict":
			return "목표가 방금 바뀌었어요. 새로고침한 뒤 다시 확인해 주세요.";
		case "unauthorized":
			return "다시 로그인해 주세요.";
		default:
			return "저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.";
	}
}
