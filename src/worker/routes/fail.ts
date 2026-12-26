// POST /api/fail — 오늘은 실패라고 남긴다(본문 없음). 판정일은 서버 시각으로 정한다.
// 판정(judgments)은 쓰지 않는다. 그날 체크를 막아 cron 이 실패로 확정하게 하고, 돌려까기(POST /api/copy)를 바로 받을 수 있게 한다.
//   - 정상(이미 남겼어도): 200 { ok, judgeDate }
//   - 오늘 이미 체크함: 409 already_checked
//   - 비로그인 401, 목표 없음 404 no_goal, 참여 기간 밖 400 not_in_period

import { judgeDateOf } from "../../shared/day.ts";
import type { AppEnv } from "../env.ts";
import { json } from "../http.ts";
import { getSessionUserId } from "../session.ts";

export async function handleFail(request: Request, env: AppEnv, now = new Date()): Promise<Response> {
	const userId = await getSessionUserId(request, env, now);
	if (!userId) return fail(401, "unauthorized");

	const db = env.DB;
	const today = judgeDateOf(now);
	// 체크와 동시에 와도 한쪽만 남게, 체크가 없는지를 넣는 문장 안에서 본다(check.ts 도 같다).
	const [, failed, check, goal] = await db.batch<unknown>([
		db
			.prepare(
				`INSERT INTO day_fails (user_id, judge_date, failed_at)
				 SELECT user_id, ?1, ?2 FROM goals WHERE user_id = ?3 AND start_date <= ?1 AND end_date >= ?1
				   AND NOT EXISTS (SELECT 1 FROM checks WHERE user_id = ?3 AND judge_date = ?1)
				 ON CONFLICT(user_id, judge_date) DO NOTHING`,
			)
			.bind(today, now.getTime(), userId),
		db.prepare("SELECT 1 FROM day_fails WHERE user_id = ? AND judge_date = ?").bind(userId, today),
		db.prepare("SELECT 1 FROM checks WHERE user_id = ? AND judge_date = ?").bind(userId, today),
		db.prepare("SELECT 1 FROM goals WHERE user_id = ?").bind(userId),
	]);
	if (failed?.results.length) return json({ ok: true, judgeDate: today });
	if (check?.results.length) return fail(409, "already_checked");
	if (!goal?.results.length) return fail(404, "no_goal");
	return fail(400, "not_in_period");
}

function fail(status: number, error: string): Response {
	return json({ ok: false, error }, { status });
}
