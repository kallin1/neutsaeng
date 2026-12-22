// GET /api/friends — 내가 목표를 볼 수 있는 사람과 나에게 베팅한 사람, 관계는 항목의 값으로 구분
//   - 정상: 200 { ok, ...FriendsView }
//   - 비로그인: 401

import type { BetPick } from "../../shared/bet.ts";
import { judgeDateOf } from "../../shared/day.ts";
import type { FriendGoalView, FriendsView, FriendView } from "../../shared/friends.ts";
import { dayResultsOf } from "../../shared/home.ts";
import type { AppEnv } from "../env.ts";
import { CURRENT_GOAL_ROUND } from "../goal-round.ts";
import { json } from "../http.ts";
import { getSessionUserId } from "../session.ts";

/** 목록 상한 */
export const FRIENDS_LIMIT = 100;

interface Relation {
	userId: string;
	canSee: boolean;
	canSeeMyGoal: boolean;
}

interface GoalRow {
	user_id: string;
	text: string;
	start_date: string;
	end_date: string;
	share_id: string;
}

export async function handleFriends(request: Request, env: AppEnv, now = new Date()): Promise<Response> {
	const userId = await getSessionUserId(request, env, now);
	if (!userId) return json({ ok: false, error: "unauthorized" }, { status: 401 });

	const db = env.DB;
	const today = judgeDateOf(now);
	const relations = await relationsOf(db, userId);
	if (relations.length === 0) return json({ ok: true, today, friends: [] });

	// IN (?, …) 는 D1 바인딩 100개 한도에 걸려 ID 묶음을 JSON 하나로 넘긴다.
	const allIds = JSON.stringify(relations.map((r) => r.userId));
	// 공유 링크가 공개 범위라, 목표 현황은 링크를 열었거나 베팅했거나 공개받은 사람 것만 읽는다.
	const seenIds = JSON.stringify(relations.filter((r) => r.canSee).map((r) => r.userId));
	const inIds = "IN (SELECT value FROM json_each(?))";
	const [namesRes, goalsRes, checksRes, judgmentsRes, myBetsRes, theirBetsRes] = await db.batch<unknown>([
		db.prepare(`SELECT id, display_name FROM users WHERE id ${inIds}`).bind(allIds),
		db
			.prepare(
				`SELECT g.user_id, g.text, g.start_date, g.end_date, s.id AS share_id
				 FROM goals g JOIN share_links s ON s.user_id = g.user_id
				 WHERE g.user_id ${inIds}`,
			)
			.bind(seenIds),
		db.prepare(`SELECT user_id, judge_date FROM checks WHERE user_id ${inIds}`).bind(seenIds),
		db.prepare(`SELECT user_id, judge_date, success FROM judgments WHERE user_id ${inIds}`).bind(seenIds),
		db
			.prepare(
				`SELECT b.owner_id AS user_id, b.pick FROM bets b JOIN goals g ON g.user_id = b.owner_id
				 WHERE b.bettor_id = ? AND b.owner_id ${inIds} AND b.goal_round = ${CURRENT_GOAL_ROUND}`,
			)
			.bind(userId, seenIds),
		db
			.prepare(
				`SELECT b.bettor_id AS user_id, b.pick FROM bets b JOIN goals g ON g.user_id = b.owner_id
				 WHERE b.owner_id = ? AND b.bettor_id ${inIds} AND b.goal_round = ${CURRENT_GOAL_ROUND}`,
			)
			.bind(userId, allIds),
	]);

	const names = new Map(rows<{ id: string; display_name: string }>(namesRes).map((n) => [n.id, n.display_name]));
	const goals = new Map(rows<GoalRow>(goalsRes).map((g) => [g.user_id, g]));
	const checkDates = groupBy(rows<{ user_id: string; judge_date: string }>(checksRes), (c) => c.judge_date);
	const judgments = groupBy(rows<{ user_id: string; judge_date: string; success: number }>(judgmentsRes), (j) => j);
	const myBets = picksById(myBetsRes);
	const theirBets = picksById(theirBetsRes);

	const goalViewOf = (id: string): FriendGoalView | null => {
		const g = goals.get(id);
		if (!g) return null;
		const dates = new Set(checkDates.get(id));
		const judged = new Map((judgments.get(id) ?? []).map((j) => [j.judge_date, j.success === 1]));
		return {
			shareId: g.share_id,
			goal: { text: g.text, startDate: g.start_date, endDate: g.end_date },
			results: dayResultsOf({ startDate: g.start_date, endDate: g.end_date, today, judgments: judged, checkDates: dates }),
			todayDone: dates.has(today),
			myBet: myBets.get(id) ?? null,
		};
	};
	const friends = relations.flatMap((r): FriendView[] => {
		const displayName = names.get(r.userId);
		if (displayName === undefined) return [];
		return [
			{
				userId: r.userId,
				displayName,
				visible: r.canSee ? goalViewOf(r.userId) : null,
				theirBet: theirBets.get(r.userId) ?? null,
				canSeeMyGoal: r.canSeeMyGoal,
			},
		];
	});
	const body: FriendsView = { today, friends };
	return json({ ok: true, ...body });
}

/**
 * 나에게 베팅한 사람은 링크를 열어야 걸 수 있으므로, views 행이 없어도 내 목표를 볼 수 있는 사람으로 센다.
 * 표마다 양방향을 한 항으로 묶는다(D1 은 compound SELECT 항 수 한도가 낮아 6항에서 실패했다).
 */
async function relationsOf(db: D1Database, userId: string): Promise<Relation[]> {
	const { results } = await relationsStatement(db, userId).all<{ user_id: string; can_see: number; sees_mine: number }>();
	return results.map((r) => ({ userId: r.user_id, canSee: r.can_see === 1, canSeeMyGoal: r.sees_mine === 1 }));
}

/** 친구 목록 쿼리. 홈(/api/home)이 친구 수를 셀 때도 같은 기준을 쓴다. */
export function relationsStatement(db: D1Database, userId: string): D1PreparedStatement {
	return db
		.prepare(
			`SELECT r.user_id, MAX(r.can_see) AS can_see, MAX(r.bet_on_me) AS bet_on_me, MAX(r.sees_mine) AS sees_mine
			 FROM (
			   SELECT CASE WHEN viewer_id = ?1 THEN owner_id ELSE viewer_id END AS user_id, first_viewed_at AS at,
			     viewer_id = ?1 AS can_see, 0 AS bet_on_me, owner_id = ?1 AS sees_mine
			   FROM views WHERE viewer_id = ?1 OR owner_id = ?1
			   UNION ALL
			   SELECT CASE WHEN bettor_id = ?1 THEN owner_id ELSE bettor_id END, updated_at, bettor_id = ?1, owner_id = ?1, owner_id = ?1
			   FROM bets WHERE bettor_id = ?1 OR (owner_id = ?1 AND bettor_id IS NOT NULL)
			   UNION ALL
			   SELECT CASE WHEN viewer_id = ?1 THEN owner_id ELSE viewer_id END, revealed_at, viewer_id = ?1, 0, owner_id = ?1
			   FROM reveals WHERE viewer_id = ?1 OR owner_id = ?1
			 ) r
			 GROUP BY r.user_id
			 HAVING MAX(r.can_see) = 1 OR MAX(r.bet_on_me) = 1
			 ORDER BY MAX(r.at) DESC, r.user_id
			 LIMIT ?2`,
		)
		.bind(userId, FRIENDS_LIMIT);
}

function picksById(result: unknown): Map<string, BetPick> {
	return new Map(rows<{ user_id: string; pick: BetPick }>(result).map((b) => [b.user_id, b.pick]));
}

function groupBy<T extends { user_id: string }, V>(items: T[], value: (item: T) => V): Map<string, V[]> {
	const groups = new Map<string, V[]>();
	for (const item of items) {
		const list = groups.get(item.user_id) ?? [];
		list.push(value(item));
		groups.set(item.user_id, list);
	}
	return groups;
}

function rows<T>(result: unknown): T[] {
	return ((result as D1Result<T> | undefined)?.results ?? []) as T[];
}
