// POST /api/bets — 공유 링크 주인의 지금 목표에 걸기, body { shareId, pick }
//   - 정상: 200 { ok, ...PlacedBet }. 한 번 걸면 바꿀 수 없어, 이미 걸었으면 처음 건 베팅을 그대로 돌려준다
//   - 잘못된 요청: 400
//   - 비로그인: 401
//   - 자기 목표: 403
//   - 베팅을 받지 않음(결과가 이미 정해짐, 시즌 끝남, 참여 1일): 403
//   - 존재하지 않는 링크: 404
// GET /api/bets/mine — 내 목표에 건 베팅
//   - 정상: 200 { ok, ...BetsOnMe }
//   - 비로그인: 401
//   - 존재하지 않는 목표: 404

import type { BetOnMe, BetPick, BetsOnMe, BetView, PlacedBet } from "../../shared/bet.ts";
import { judgeDateOf } from "../../shared/day.ts";
import { PASS_RATIO } from "../../shared/season.ts";
import { isShareId } from "../../shared/share.ts";
import type { AppEnv } from "../env.ts";
import { CURRENT_GOAL_ROUND } from "../goal-round.ts";
import { json, notFound } from "../http.ts";
import { getSessionUserId } from "../session.ts";

/**
 * 이상과 미만이 둘 다 아직 가능한 목표. isBetOpen(src/shared/bet.ts)과 답이 같아야 한다.
 * success_days: 오늘까지 해낸 날(판정 전이면 체크로), days_left: 오늘 결과를 남겼으면 내일부터, 아니면 오늘부터 남은 날
 */
const OPEN_GOALS = `
	SELECT user_id, round FROM (
	  SELECT g.user_id, ${CURRENT_GOAL_ROUND} AS round,
	    julianday(g.end_date) - julianday(g.start_date) + 1 AS joined_days,
	    julianday(g.end_date) - julianday(?1) + 1
	      - (EXISTS (SELECT 1 FROM checks c WHERE c.user_id = g.user_id AND c.judge_date = ?1)
	         OR EXISTS (SELECT 1 FROM day_fails f WHERE f.user_id = g.user_id AND f.judge_date = ?1)) AS days_left,
	    (SELECT COUNT(*) FROM judgments j
	      WHERE j.user_id = g.user_id AND j.success = 1 AND j.judge_date >= g.start_date AND j.judge_date < ?1)
	    + (SELECT COUNT(*) FROM checks c
	        WHERE c.user_id = g.user_id AND c.judge_date BETWEEN g.start_date AND ?1
	          AND NOT EXISTS (SELECT 1 FROM judgments j WHERE j.user_id = c.user_id AND j.judge_date = c.judge_date)) AS success_days
	  FROM share_links s JOIN goals g ON g.user_id = s.user_id
	  WHERE s.id = ?2 AND ?1 <= g.end_date AND g.start_date < g.end_date
	)
	WHERE success_days * ?4 < joined_days * ?3 AND (success_days + days_left) * ?4 >= joined_days * ?3`;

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
	// 건 사람이 있을 때만 넣는다(탈퇴한 뒤 남은 토큰). 닫히는 조건이 SELECT 쪽에 있어 저장 직전에 결과가 정해져도 틈이 없다.
	// 이미 걸었으면 같은 값으로 덮어써 RETURNING 이 기존 베팅을 돌려주게 한다(DO NOTHING 은 아무것도 돌려주지 않는다).
	const db = env.DB;
	// 저장 뒤 수를 같은 batch 에서 센다(화면이 그 사이 다른 사람의 베팅까지 받게).
	const [savedRes, countsRes] = await db.batch<unknown>([
		db
			.prepare(
				`INSERT INTO bets (owner_id, bettor_id, goal_round, pick, created_at, updated_at)
				 SELECT o.user_id, u.id, o.round, ?5, ?6, ?6
				 FROM (${OPEN_GOALS}) o JOIN users u ON u.id = ?7
				 WHERE o.user_id <> u.id
				 ON CONFLICT(owner_id, bettor_id, goal_round) DO UPDATE SET pick = bets.pick
				 RETURNING pick, updated_at`,
			)
			.bind(today, body.shareId, PASS_RATIO.num, PASS_RATIO.den, body.pick, now.getTime(), bettorId),
		betCountsStmt(db, body.shareId),
	]);
	const saved = savedRes?.results[0] as BetRow | undefined;
	if (saved) {
		const placed: PlacedBet = { bet: betViewOf(saved), betCounts: betCountsOf(countsRes?.results) };
		return json({ ok: true, ...placed });
	}

	return betRejection(db, bettorId, body.shareId);
}

/** 저장이 안 된 이유 */
async function betRejection(db: D1Database, bettorId: string, shareId: string): Promise<Response> {
	const goal = await db
		.prepare(
			`SELECT s.user_id, EXISTS (SELECT 1 FROM users WHERE id = ?) AS bettor_exists
			 FROM share_links s JOIN goals g ON g.user_id = s.user_id WHERE s.id = ?`,
		)
		.bind(bettorId, shareId)
		.first<{ user_id: string; bettor_exists: number }>();
	if (!goal) return notFound();
	if (goal.user_id === bettorId) return fail(403, "own_goal");
	return goal.bettor_exists === 1 ? fail(403, "bet_closed") : fail(401, "unauthorized");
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
