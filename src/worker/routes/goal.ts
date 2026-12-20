// GET /api/goal — 내 목표. 없으면 404.
// POST /api/goal — 목표 등록. body { text }. 오늘 판정일부터 12/31까지.
// PUT /api/goal — 목표 수정. body { text }.
// 응답 { ok, goal: GoalView }. 실패하면 { ok: false, error } 와 상태 코드.

import { isDangerousGoal } from "../../copy/index.ts";
import { daysBetween, judgeDateOf, SEASON_LAST_DAY } from "../../shared/day.ts";
import { GOAL_MAX_LENGTH, type GoalView } from "../../shared/goal.ts";
import type { AppEnv } from "../env.ts";
import { json } from "../http.ts";
import { getSessionUserId } from "../session.ts";

interface GoalRow {
	text: string;
	start_date: string;
	end_date: string;
}

const GOAL_COLUMNS = "text, start_date, end_date";

export async function handleGoal(request: Request, env: AppEnv, now = new Date()): Promise<Response> {
	const userId = await getSessionUserId(request, env, now);
	if (!userId) return fail(401, "unauthorized");

	if (request.method === "GET") return getGoal(env.DB, userId);

	const text = await readGoalText(request);
	if (!text) return fail(400, "bad_goal");
	if (isDangerousGoal(text)) return fail(400, "dangerous_goal");

	const today = judgeDateOf(now);
	return request.method === "PUT"
		? editGoal(env.DB, userId, text, today, now)
		: registerGoal(env.DB, userId, text, today, now);
}

async function getGoal(db: D1Database, userId: string): Promise<Response> {
	const row = await db.prepare(`SELECT ${GOAL_COLUMNS} FROM goals WHERE user_id = ?`).bind(userId).first<GoalRow>();
	return row ? json({ ok: true, goal: toView(row) }) : fail(404, "no_goal");
}

async function registerGoal(db: D1Database, userId: string, text: string, today: string, now: Date): Promise<Response> {
	if (today > SEASON_LAST_DAY) return fail(400, "season_over");

	const at = now.getTime();
	// 사용자가 있을 때만 넣는다(탈퇴한 뒤 남은 토큰). 이미 목표가 있으면 덮어쓰지 않는다.
	const row = await db
		.prepare(
			`INSERT INTO goals (user_id, text, start_date, end_date, created_at, updated_at)
			 SELECT id, ?, ?, ?, ?, ? FROM users WHERE id = ?
			 ON CONFLICT(user_id) DO NOTHING
			 RETURNING ${GOAL_COLUMNS}`,
		)
		.bind(text, today, SEASON_LAST_DAY, at, at, userId)
		.first<GoalRow>();
	if (row) return json({ ok: true, goal: toView(row) });

	const exists = await db.prepare("SELECT 1 FROM goals WHERE user_id = ?").bind(userId).first();
	return exists ? fail(409, "goal_exists") : fail(401, "unauthorized");
}

async function editGoal(db: D1Database, userId: string, text: string, today: string, now: Date): Promise<Response> {
	const at = now.getTime();
	const [updated] = await db.batch<GoalRow>([
		db
			.prepare(
				`UPDATE goals SET text = ?, updated_at = ?
				 WHERE user_id = ? AND text <> ?
				 RETURNING ${GOAL_COLUMNS}`,
			)
			.bind(text, at, userId, text),
		// 오늘 사전 생성 문구는 고치기 전 목표로 만든 것이라 지운다. 이미 보여준 문구(copies)는 둔다.
		db
			.prepare(
				`DELETE FROM pregen_copies WHERE user_id = ? AND judge_date = ?
				 AND EXISTS (SELECT 1 FROM goals WHERE user_id = ? AND text = ? AND updated_at = ?)`,
			)
			.bind(userId, today, userId, text, at),
	]);
	const row = updated?.results[0];
	if (row) return json({ ok: true, goal: toView(row) });
	return editRejection(db, userId, text);
}

/** 수정이 안 된 이유 */
async function editRejection(db: D1Database, userId: string, text: string): Promise<Response> {
	const goal = await db.prepare(`SELECT ${GOAL_COLUMNS} FROM goals WHERE user_id = ?`).bind(userId).first<GoalRow>();
	if (!goal) return fail(404, "no_goal");
	if (goal.text === text) return fail(400, "same_goal");
	return fail(409, "edit_conflict");
}

function toView(row: GoalRow): GoalView {
	return {
		text: row.text,
		startDate: row.start_date,
		endDate: row.end_date,
		joinedDays: daysBetween(row.start_date, row.end_date) + 1,
	};
}

/** 앞뒤 공백을 뺀 목표 문구. 비었거나 너무 길면 null. */
async function readGoalText(request: Request): Promise<string | null> {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return null;
	}
	if (typeof body !== "object" || body === null) return null;
	const raw = (body as Record<string, unknown>).text;
	if (typeof raw !== "string") return null;
	const text = raw.trim();
	return text.length > 0 && text.length <= GOAL_MAX_LENGTH ? text : null;
}

function fail(status: number, error: string): Response {
	return json({ ok: false, error }, { status });
}
