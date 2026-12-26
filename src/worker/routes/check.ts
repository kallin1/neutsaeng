// POST /api/check — 오늘 체크 저장. body { note?: string }(한 줄 기록, 선택).
// 판정일은 서버 시각으로 정한다. 1인 1일 1회이고, 이미 체크했으면 오류 대신 저장된 체크를 돌려준다.
// 오늘을 실패로 남겼으면(POST /api/fail) 409 already_failed.
// 문구는 별도 요청(POST /api/copy)이라 문구가 실패해도 체크는 남는다.
// 응답 { ok, created, check: CheckView }. 실패하면 { ok: false, error } 와 상태 코드.

import { NOTE_MAX_LENGTH, type CheckView } from "../../shared/check.ts";
import { judgeDateOf } from "../../shared/day.ts";
import type { AppEnv } from "../env.ts";
import { json } from "../http.ts";
import { getSessionUserId } from "../session.ts";

interface CheckRow {
	judge_date: string;
	checked_at: number;
	note: string | null;
}

const CHECK_COLUMNS = "judge_date, checked_at, note";

export async function handleCheck(request: Request, env: AppEnv, now = new Date()): Promise<Response> {
	const userId = await getSessionUserId(request, env, now);
	if (!userId) return fail(401, "unauthorized");

	const note = await readNote(request);
	if (note === undefined) return fail(400, "bad_note");

	const today = judgeDateOf(now);

	// 참여 기간 안일 때만 넣는다. 이미 체크했으면 덮어쓰지 않는다(처음 저장한 시각이 판정 기준).
	const inserted = await env.DB.prepare(
		`INSERT INTO checks (user_id, judge_date, checked_at, note)
		 SELECT user_id, ?, ?, ? FROM goals WHERE user_id = ? AND start_date <= ? AND end_date >= ?
		   AND NOT EXISTS (SELECT 1 FROM day_fails f WHERE f.user_id = goals.user_id AND f.judge_date = ?)
		 ON CONFLICT(user_id, judge_date) DO NOTHING
		 RETURNING ${CHECK_COLUMNS}`,
	)
		.bind(today, now.getTime(), note, userId, today, today, today)
		.first<CheckRow>();
	if (inserted) return json({ ok: true, created: true, check: toView(inserted) });

	return checkRejection(env.DB, userId, today);
}

/** 저장이 안 된 이유. 이미 체크했으면 그 체크를 돌려준다. */
async function checkRejection(db: D1Database, userId: string, today: string): Promise<Response> {
	const [existing, goal, failed] = await db.batch<unknown>([
		db.prepare(`SELECT ${CHECK_COLUMNS} FROM checks WHERE user_id = ? AND judge_date = ?`).bind(userId, today),
		db.prepare("SELECT 1 FROM goals WHERE user_id = ?").bind(userId),
		db.prepare("SELECT 1 FROM day_fails WHERE user_id = ? AND judge_date = ?").bind(userId, today),
	]);
	const row = existing?.results[0] as CheckRow | undefined;
	if (row) return json({ ok: true, created: false, check: toView(row) });
	if (failed?.results.length) return fail(409, "already_failed");
	if (!goal?.results.length) return fail(404, "no_goal");
	return fail(400, "not_in_period");
}

function toView(row: CheckRow): CheckView {
	return { judgeDate: row.judge_date, checkedAt: row.checked_at, note: row.note };
}

/**
 * 앞뒤 공백을 뺀 한 줄 기록. 없거나 비었으면 null, 형식이 틀렸거나 너무 길면 undefined.
 * 내용 검사는 문구를 만들 때(src/copy) 한다. 여기서는 저장만.
 */
async function readNote(request: Request): Promise<string | null | undefined> {
	let body: unknown = {};
	const raw = await request.text();
	if (raw.trim()) {
		try {
			body = JSON.parse(raw);
		} catch {
			return undefined;
		}
	}
	if (typeof body !== "object" || body === null) return undefined;
	const value = (body as Record<string, unknown>).note;
	if (value === undefined || value === null) return null;
	if (typeof value !== "string") return undefined;
	const note = value.trim();
	if (note.length === 0) return null;
	return [...note].length <= NOTE_MAX_LENGTH ? note : undefined;
}

function fail(status: number, error: string): Response {
	return json({ ok: false, error }, { status });
}
