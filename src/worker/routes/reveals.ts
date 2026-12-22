// POST /api/reveals — 고른 사람에게 링크 없이도 내 목표를 보도록 허용(거두지 않음), body { userIds }
//   - 정상: 200 { ok, revealed: 새로 허용한 사람 수 }
//   - 잘못된 요청: 400
//   - 비로그인: 401
//   - 존재하지 않는 목표: 404

import type { AppEnv } from "../env.ts";
import { json } from "../http.ts";
import { getSessionUserId } from "../session.ts";

/** 한 번에 허용할 수 있는 사람 수(목록 상한과 같다) */
export const REVEAL_MAX_USERS = 100;

export async function handleReveal(request: Request, env: AppEnv, now = new Date()): Promise<Response> {
	const userId = await getSessionUserId(request, env, now);
	if (!userId) return fail(401, "unauthorized");

	const userIds = await readUserIds(request);
	if (!userIds) return fail(400, "bad_reveal");

	const db = env.DB;
	// 대상은 내가 목표를 볼 수 있는 사람(링크를 엶, 베팅함, 나에게 공개함)만. 아닌 ID 는 있는지 드러내지 않게 조용히 넘긴다.
	const [inserted, goal] = await db.batch([
		db
			.prepare(
				`INSERT OR IGNORE INTO reveals (owner_id, viewer_id, revealed_at)
				 SELECT g.user_id, t.value, ? FROM goals g, json_each(?) t
				 WHERE g.user_id = ?
				   AND (EXISTS (SELECT 1 FROM views WHERE viewer_id = g.user_id AND owner_id = t.value)
				     OR EXISTS (SELECT 1 FROM bets WHERE bettor_id = g.user_id AND owner_id = t.value)
				     OR EXISTS (SELECT 1 FROM reveals WHERE owner_id = t.value AND viewer_id = g.user_id))
				   AND NOT EXISTS (SELECT 1 FROM views WHERE viewer_id = t.value AND owner_id = g.user_id)
				   AND NOT EXISTS (SELECT 1 FROM bets WHERE owner_id = g.user_id AND bettor_id = t.value)`,
			)
			.bind(now.getTime(), JSON.stringify(userIds), userId),
		db.prepare("SELECT 1 FROM goals WHERE user_id = ?").bind(userId),
	]);
	if (!goal?.results.length) return fail(404, "no_goal");
	return json({ ok: true, revealed: inserted?.meta.changes ?? 0 });
}

/** 1~100개의 비어 있지 않은 문자열. 아니면 null. */
async function readUserIds(request: Request): Promise<string[] | null> {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return null;
	}
	if (typeof body !== "object" || body === null) return null;
	const { userIds } = body as Record<string, unknown>;
	if (!Array.isArray(userIds) || userIds.length < 1 || userIds.length > REVEAL_MAX_USERS) return null;
	return userIds.every((id) => typeof id === "string" && id.length > 0) ? (userIds as string[]) : null;
}

function fail(status: number, error: string): Response {
	return json({ ok: false, error }, { status });
}
