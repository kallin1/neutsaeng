// GET /api/result — 세션 사용자의 시즌 결과(ResultView). cron 이 12/31 판정 때 쓴 results 를 읽기만 한다.
// - 1/1 04:00 전, 집계 전: 200 { status: "pending" }
// - 집계 뒤: 200 { status: "ready", ... }
// - 비로그인: 401
// - 목표 없음: 404

import { resultComment } from "../../copy/result.ts";
import { addDays, judgeDateOf, SEASON_LAST_DAY } from "../../shared/day.ts";
import { SUPPORTER_NAMES_LIMIT, type ResultDay, type ResultView } from "../../shared/result.ts";
import { isSeasonSuccess } from "../../shared/season.ts";
import type { AppEnv } from "../env.ts";
import { CURRENT_GOAL_ROUND } from "../goal-round.ts";
import { json } from "../http.ts";
import { getSessionUserId } from "../session.ts";

interface GoalResultRow {
	text: string;
	start_date: string;
	end_date: string;
	success_days: number | null;
	joined_days: number | null;
	bets_success: number | null;
	bets_fail: number | null;
}

export async function handleResult(request: Request, env: AppEnv, now = new Date()): Promise<Response> {
	const userId = await getSessionUserId(request, env, now);
	if (!userId) return fail(401, "unauthorized");

	const db = env.DB;
	// 1/1 04:00 에 몰리는 요청이라 1번 왕복으로 다 읽는다.
	const [goal, judgments, checks, names] = await db.batch<unknown>([
		db
			.prepare(
				`SELECT g.text, g.start_date, g.end_date, r.success_days, r.joined_days, r.bets_success, r.bets_fail
				 FROM goals g LEFT JOIN results r ON r.user_id = g.user_id
				 WHERE g.user_id = ?`,
			)
			.bind(userId),
		db.prepare("SELECT judge_date, success FROM judgments WHERE user_id = ?").bind(userId),
		db.prepare("SELECT judge_date, note FROM checks WHERE user_id = ?").bind(userId),
		db
			.prepare(
				`SELECT u.display_name FROM bets b JOIN goals g ON g.user_id = b.owner_id JOIN users u ON u.id = b.bettor_id
				 WHERE b.owner_id = ? AND b.pick = 'success' AND b.goal_round = ${CURRENT_GOAL_ROUND}
				 ORDER BY b.updated_at LIMIT ?`,
			)
			.bind(userId, SUPPORTER_NAMES_LIMIT),
	]);

	const row = rows<GoalResultRow>(goal)[0];
	if (!row) return fail(404, "no_goal");
	if (judgeDateOf(now) <= SEASON_LAST_DAY || row.success_days === null || row.joined_days === null) {
		return view({ status: "pending" });
	}

	const successDays = row.success_days;
	const joinedDays = row.joined_days;
	const success = isSeasonSuccess(successDays, joinedDays);
	const betCounts = { success: row.bets_success ?? 0, fail: row.bets_fail ?? 0 };
	const endDate = row.end_date < SEASON_LAST_DAY ? row.end_date : SEASON_LAST_DAY;
	return view({
		status: "ready",
		goal: row.text,
		startDate: row.start_date,
		endDate,
		successDays,
		joinedDays,
		success,
		days: daysOf(
			row.start_date,
			endDate,
			rows<{ judge_date: string; success: number }>(judgments),
			rows<{ judge_date: string; note: string | null }>(checks),
		),
		comment: resultComment(successDays, joinedDays),
		betCounts,
		correctBets: success ? betCounts.success : betCounts.fail,
		// 실패를 맞힌 친구를 짚어 주면 놀리는 것처럼 보여, 결과와 상관없이 성공에 건 친구만 준다
		supporterNames: rows<{ display_name: string }>(names).map((r) => r.display_name),
	});
}

/** 판정이 빠진 날은 실패로 둔다(results 의 성공 일수와 맞추려고) */
function daysOf(
	startDate: string,
	endDate: string,
	judgments: { judge_date: string; success: number }[],
	checks: { judge_date: string; note: string | null }[],
): ResultDay[] {
	const succeeded = new Set(judgments.filter((j) => j.success === 1).map((j) => j.judge_date));
	const notes = new Map(checks.map((c) => [c.judge_date, c.note]));
	const days: ResultDay[] = [];
	for (let date = startDate; date <= endDate; date = addDays(date, 1)) {
		days.push({ date, result: succeeded.has(date) ? "success" : "fail", note: notes.get(date) ?? null });
	}
	return days;
}

function view(result: ResultView): Response {
	return json({ ok: true, ...result });
}

function rows<T>(result: unknown): T[] {
	return ((result as D1Result<T> | undefined)?.results ?? []) as T[];
}

function fail(status: number, error: string): Response {
	return json({ ok: false, error }, { status });
}
