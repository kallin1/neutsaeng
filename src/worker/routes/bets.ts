// POST /api/bets — 공유 링크 주인의 지금 목표에 걸기, 마감 전이면 바꾸기, body { shareId, pick }
//   - 정상: 200 { ok, ...PlacedBet }
//   - 잘못된 요청: 400
//   - 비로그인: 401
//   - 자기 목표: 403
//   - 베팅 기간 아님(마감 지남, 참여 1일): 403
//   - 존재하지 않는 링크: 404
// GET /api/bets/mine — 내 목표에 건 베팅
//   - 정상: 200 { ok, ...BetsOnMe }
//   - 비로그인: 401
//   - 존재하지 않는 목표: 404

import type { BetOnMe, BetPick, BetsOnMe, BetView, PlacedBet } from "../../shared/bet.ts";
import { judgeDateOf } from "../../shared/day.ts";
import { isShareId } from "../../shared/share.ts";
import type { AppEnv } from "../env.ts";
import { CURRENT_GOAL_ROUND } from "../goal-round.ts";
import { json, notFound } from "../http.ts";
import { getSessionUserId } from "../session.ts";

/** 내 목표에 건 베팅 목록 상한 */
export const BETS_ON_ME_LIMIT = 100;

export interface BetRow {
	pick: BetPick;
	updated_at: number;
}

export async function handlePlaceBet(request: Request, env: AppEnv, now = new Date()): Promise<Response> {
	const bettorId = await getSessionUserId(request, env, now);
	if (!bettorId) return fail(401, "unauthorized");

	const body = await readBetBody(request);
	if (!body) return fail(400, "bad_bet");
	if (!isShareId(body.shareId)) return notFound();

	const today = judgeDateOf(now);
	// 건 사람이 있을 때만 넣는다(탈퇴한 뒤 남은 토큰). 마감 조건이 SELECT 쪽에 있어 마감 뒤에는 바꾸기도 막힌다.
	// 마감일이 NULL(참여 1일)이면 비교가 거짓이라 막힌다.
	const db = env.DB;
	// 저장 뒤 수를 같은 batch 에서 센다(화면이 그 사이 다른 사람의 베팅까지 받게).
	const [savedRes, countsRes] = await db.batch<unknown>([
		db
			.prepare(
				`INSERT INTO bets (owner_id, bettor_id, goal_round, pick, created_at, updated_at)
				 SELECT s.user_id, u.id, ${CURRENT_GOAL_ROUND}, ?, ?, ?
				 FROM share_links s JOIN goals g ON g.user_id = s.user_id JOIN users u ON u.id = ?
				 WHERE s.id = ? AND s.user_id <> u.id AND ? <= g.bet_deadline_date
				 ON CONFLICT(owner_id, bettor_id, goal_round) DO UPDATE SET pick = excluded.pick, updated_at = excluded.updated_at
				 RETURNING pick, updated_at`,
			)
			.bind(body.pick, now.getTime(), now.getTime(), bettorId, body.shareId, today),
		betCountsStmt(db, body.shareId),
	]);
	const saved = savedRes?.results[0] as BetRow | undefined;
	if (saved) {
		const placed: PlacedBet = { bet: betViewOf(saved), betCounts: betCountsOf(countsRes?.results) };
		return json({ ok: true, ...placed });
	}

	return betRejection(db, bettorId, body.shareId, today);
}

/** 저장이 안 된 이유 */
async function betRejection(db: D1Database, bettorId: string, shareId: string, today: string): Promise<Response> {
	const goal = await db
		.prepare("SELECT s.user_id, g.bet_deadline_date FROM share_links s JOIN goals g ON g.user_id = s.user_id WHERE s.id = ?")
		.bind(shareId)
		.first<{ user_id: string; bet_deadline_date: string | null }>();
	if (!goal) return notFound();
	if (goal.user_id === bettorId) return fail(403, "own_goal");
	if (goal.bet_deadline_date === null || goal.bet_deadline_date < today) return fail(403, "bet_closed");
	return fail(401, "unauthorized");
}

export async function handleBetsOnMe(request: Request, env: AppEnv, now = new Date()): Promise<Response> {
	const userId = await getSessionUserId(request, env, now);
	if (!userId) return fail(401, "unauthorized");

	const db = env.DB;
	const [goalRes, countsRes, betsRes] = await db.batch<unknown>([
		db.prepare(`SELECT ${CURRENT_GOAL_ROUND} AS round FROM goals g WHERE g.user_id = ?`).bind(userId),
		db
			.prepare(
				`SELECT b.pick, COUNT(*) AS n FROM bets b JOIN goals g ON g.user_id = b.owner_id
				 WHERE b.owner_id = ? AND b.goal_round = ${CURRENT_GOAL_ROUND} GROUP BY b.pick`,
			)
			.bind(userId),
		db
			.prepare(
				`SELECT u.display_name, b.pick, b.goal_round
				 FROM bets b LEFT JOIN users u ON u.id = b.bettor_id
				 WHERE b.owner_id = ?
				 ORDER BY b.goal_round DESC, b.updated_at DESC
				 LIMIT ?`,
			)
			.bind(userId, BETS_ON_ME_LIMIT),
	]);
	const goal = goalRes?.results[0] as { round: number } | undefined;
	if (!goal) return fail(404, "no_goal");

	const rows = (betsRes?.results ?? []) as { display_name: string | null; pick: BetPick; goal_round: number }[];
	const body: BetsOnMe = {
		counts: betCountsOf(countsRes?.results),
		bets: rows.map((r): BetOnMe => ({ name: r.display_name, pick: r.pick, goalChanged: r.goal_round < goal.round })),
	};
	return json({ ok: true, ...body });
}

export function betViewOf(row: BetRow): BetView {
	return { pick: row.pick, updatedAt: row.updated_at };
}

/** 공유 링크 주인의 지금 목표에 건 베팅 수. 결과는 betCountsOf 로 */
export function betCountsStmt(db: D1Database, shareId: string): D1PreparedStatement {
	return db
		.prepare(
			`SELECT b.pick, COUNT(*) AS n
			 FROM share_links s JOIN goals g ON g.user_id = s.user_id
			 JOIN bets b ON b.owner_id = s.user_id AND b.goal_round = ${CURRENT_GOAL_ROUND}
			 WHERE s.id = ? GROUP BY b.pick`,
		)
		.bind(shareId);
}

/** `SELECT pick, COUNT(*) AS n … GROUP BY pick` 결과 → 선택별 수(없는 쪽은 0) */
export function betCountsOf(rows: unknown[] | undefined): Record<BetPick, number> {
	const counts = { success: 0, fail: 0 };
	for (const { pick, n } of (rows ?? []) as { pick: BetPick; n: number }[]) counts[pick] = n;
	return counts;
}

async function readBetBody(request: Request): Promise<{ shareId: string; pick: BetPick } | null> {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return null;
	}
	if (typeof body !== "object" || body === null) return null;
	const { shareId, pick } = body as Record<string, unknown>;
	if (typeof shareId !== "string" || (pick !== "success" && pick !== "fail")) return null;
	return { shareId, pick };
}

function fail(status: number, error: string): Response {
	return json({ ok: false, error }, { status });
}
