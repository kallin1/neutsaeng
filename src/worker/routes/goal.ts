// GET /api/goal — 내 목표. 없으면 404.
// POST /api/goal — 목표 등록. body { text }. 오늘 판정일부터 12/31까지, 베팅 마감일과 공유 링크를 함께 저장한다.
// PUT /api/goal — 목표 수정. body { text }. 베팅 마감일까지 1번만. 고친 판정일부터 참여 기간과 베팅 마감일을 다시 정하고, 새 마감일이 고친 날이면 하루 늘린다.
// 응답 { ok, goal: GoalView }. 실패하면 { ok: false, error } 와 상태 코드.

import { isDangerousGoal } from "../../copy/index.ts";
import { daysBetween, judgeDateOf } from "../../shared/day.ts";
import { editedGoalPeriodFrom, GOAL_MAX_LENGTH, goalPeriodFrom, type GoalView } from "../../shared/goal.ts";
import type { AppEnv } from "../env.ts";
import { json } from "../http.ts";
import { recordShare } from "../metrics.ts";
import { getSessionUserId } from "../session.ts";
import { createShareLinkStmt } from "./share.ts";

export interface GoalRow {
	text: string;
	start_date: string;
	end_date: string;
	bet_deadline_date: string | null;
	edited_at: number | null;
}

export const GOAL_COLUMNS = "text, start_date, end_date, bet_deadline_date, edited_at";

export async function handleGoal(request: Request, env: AppEnv, now = new Date()): Promise<Response> {
	const userId = await getSessionUserId(request, env, now);
	if (!userId) return fail(401, "unauthorized");

	const today = judgeDateOf(now);
	if (request.method === "GET") return getGoal(env.DB, userId, today);

	const text = await readGoalText(request);
	if (!text) return fail(400, "bad_goal");
	if (isDangerousGoal(text)) return fail(400, "dangerous_goal");

	return request.method === "PUT"
		? editGoal(env.DB, userId, text, today, now)
		: registerGoal(env, userId, text, today, now);
}

async function getGoal(db: D1Database, userId: string, today: string): Promise<Response> {
	const row = await db.prepare(`SELECT ${GOAL_COLUMNS} FROM goals WHERE user_id = ?`).bind(userId).first<GoalRow>();
	return row ? json({ ok: true, goal: goalViewOf(row, today) }) : fail(404, "no_goal");
}

async function registerGoal(env: AppEnv, userId: string, text: string, today: string, now: Date): Promise<Response> {
	const period = goalPeriodFrom(today);
	if (!period) return fail(400, "season_over");

	const db = env.DB;
	const at = now.getTime();
	// 사용자가 있을 때만 넣는다(탈퇴한 뒤 남은 토큰). 이미 목표가 있으면 덮어쓰지 않는다.
	const [inserted, linked] = await db.batch<GoalRow>([
		db
			.prepare(
				`INSERT INTO goals (user_id, text, start_date, end_date, bet_deadline_date, created_at, updated_at)
				 SELECT id, ?, ?, ?, ?, ?, ? FROM users WHERE id = ?
				 ON CONFLICT(user_id) DO NOTHING
				 RETURNING ${GOAL_COLUMNS}`,
			)
			.bind(text, period.startDate, period.endDate, period.betDeadlineDate, at, at, userId),
		createShareLinkStmt(db, userId, at),
	]);
	const row = inserted?.results[0];
	if (row) {
		if ((linked?.meta.changes ?? 0) > 0) recordShare(env, "link_created");
		return json({ ok: true, goal: goalViewOf(row, today) });
	}

	const exists = await db.prepare("SELECT 1 FROM goals WHERE user_id = ?").bind(userId).first();
	return exists ? fail(409, "goal_exists") : fail(401, "unauthorized");
}

async function editGoal(db: D1Database, userId: string, text: string, today: string, now: Date): Promise<Response> {
	// 고친 목표는 오늘을 1일째로 다시 시작한다. 전 기록은 지우지 않고 시작일 앞이라 결과에서 빠진다.
	const period = editedGoalPeriodFrom(today);
	if (!period) return editRejection(db, userId, text, today);

	const at = now.getTime();
	const [updated] = await db.batch<GoalRow>([
		db
			.prepare(
				`UPDATE goals SET text = ?, edited_at = ?, updated_at = ?, start_date = ?, end_date = ?, bet_deadline_date = ?
				 WHERE user_id = ? AND bet_deadline_date >= ? AND edited_at IS NULL AND text <> ?
				 RETURNING ${GOAL_COLUMNS}`,
			)
			.bind(text, at, at, period.startDate, period.endDate, period.betDeadlineDate, userId, today, text),
		// 오늘 사전 생성 문구는 고치기 전 목표로 만든 것이라 지운다. 이미 보여준 문구(copies)는 둔다.
		db
			.prepare(
				`DELETE FROM pregen_copies WHERE user_id = ? AND judge_date = ?
				 AND EXISTS (SELECT 1 FROM goals WHERE user_id = ? AND edited_at = ?)`,
			)
			.bind(userId, today, userId, at),
	]);
	const row = updated?.results[0];
	if (row) return json({ ok: true, goal: goalViewOf(row, today) });
	return editRejection(db, userId, text, today);
}

/** 수정이 안 된 이유 */
async function editRejection(db: D1Database, userId: string, text: string, today: string): Promise<Response> {
	const goal = await db.prepare(`SELECT ${GOAL_COLUMNS} FROM goals WHERE user_id = ?`).bind(userId).first<GoalRow>();
	if (!goal) return fail(404, "no_goal");
	if (goal.bet_deadline_date === null || goal.bet_deadline_date < today) return fail(403, "edit_not_allowed");
	if (goal.edited_at !== null) return fail(409, "already_edited");
	if (goal.text === text) return fail(400, "same_goal");
	return fail(409, "edit_conflict");
}

/** 목표 행 → 응답 모양(/api/home 도 쓴다) */
export function goalViewOf(row: GoalRow, today: string): GoalView {
	return {
		text: row.text,
		startDate: row.start_date,
		endDate: row.end_date,
		joinedDays: daysBetween(row.start_date, row.end_date) + 1,
		betDeadlineDate: row.bet_deadline_date,
		edited: row.edited_at !== null,
		editableToday: row.bet_deadline_date !== null && today <= row.bet_deadline_date && row.edited_at === null,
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
