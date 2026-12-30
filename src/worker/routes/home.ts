// GET /api/home — 홈 화면에 필요한 값(HomeView). 로그인 안 했으면 401.
// 저장된 값만 읽는다. 문구를 새로 만들지 않는다(문구는 POST /api/copy).

import type { BetPick } from "../../shared/bet.ts";
import type { CheckView } from "../../shared/check.ts";
import { addDays, judgeDateOf } from "../../shared/day.ts";
import { dayResultsOf, type HomeView, type StoredCopyView } from "../../shared/home.ts";
import { toCopyResult, type CopyDbRow } from "../ai/store.ts";
import type { AppEnv } from "../env.ts";
import { json } from "../http.ts";
import { getSessionUserId } from "../session.ts";
import { CURRENT_GOAL_ROUND } from "../goal-round.ts";
import { GOAL_COLUMNS, goalViewOf, type GoalRow } from "./goal.ts";

export async function handleHome(request: Request, env: AppEnv, now = new Date()): Promise<Response> {
	const userId = await getSessionUserId(request, env, now);
	const home = userId && (await loadHomeView(env.DB, userId, now));
	// 로그인 안 했거나, 탈퇴한 뒤 남은 액세스 토큰
	return home ? json({ ok: true, ...home }) : json({ ok: false, error: "unauthorized" }, { status: 401 });
}

/** 홈 데이터. 탈퇴해 사용자가 없으면 null. userId 는 반드시 세션 사용자여야 한다. */
export async function loadHomeView(db: D1Database, userId: string, now: Date): Promise<HomeView | null> {
	const today = judgeDateOf(now);
	const yesterday = addDays(today, -1);
	// 1번 왕복으로 다 읽는다.
	const [user, goal, checks, judgments, copies, bets, share, dayFail, myBet] = await db.batch<unknown>([
		db.prepare("SELECT 1 FROM users WHERE id = ?").bind(userId),
		db.prepare(`SELECT ${GOAL_COLUMNS} FROM goals WHERE user_id = ?`).bind(userId),
		db.prepare("SELECT judge_date, checked_at, note FROM checks WHERE user_id = ?").bind(userId),
		db.prepare("SELECT judge_date, success FROM judgments WHERE user_id = ?").bind(userId),
		db
			.prepare(
				`SELECT judge_date, kind, text, image_id, meme_top, meme_bottom, source, reason, style, opened
				 FROM copies WHERE user_id = ? AND judge_date IN (?, ?)`,
			)
			.bind(userId, today, yesterday),
		db
			.prepare(
				`SELECT b.pick, COUNT(*) AS n FROM bets b JOIN goals g ON g.user_id = b.owner_id
				 WHERE b.owner_id = ? AND b.goal_round = ${CURRENT_GOAL_ROUND} GROUP BY b.pick`,
			)
			.bind(userId),
		db.prepare("SELECT id FROM share_links WHERE user_id = ?").bind(userId),
		db.prepare("SELECT 1 FROM day_fails WHERE user_id = ? AND judge_date = ?").bind(userId, today),
		db.prepare("SELECT 1 FROM bets WHERE bettor_id = ? LIMIT 1").bind(userId),
	]);

	if (rows(user).length === 0) return null;

	const home: HomeView = {
		...emptyHome(today),
		betCounts: betCountsOf(rows<{ pick: BetPick; n: number }>(bets)),
		hasMyBet: rows(myBet).length > 0,
	};
	const goalRow = rows<GoalRow>(goal)[0];
	if (!goalRow) return home;

	const checkRows = rows<{ judge_date: string; checked_at: number; note: string | null }>(checks);
	const todayCheckRow = checkRows.find((c) => c.judge_date === today);
	const copyRows = rows<CopyDbRow & { judge_date: string; opened: number }>(copies);
	const cardOf = (date: string, kind: StoredCopyView["kind"]): { copy: StoredCopyView | null; opened: boolean } => {
		const row = copyRows.find((c) => c.judge_date === date && c.kind === kind);
		return row ? { copy: toCopyResult(row), opened: row.opened === 1 } : { copy: null, opened: false };
	};

	const results = dayResultsOf({
		startDate: goalRow.start_date,
		endDate: goalRow.end_date,
		today,
		judgments: new Map(rows<{ judge_date: string; success: number }>(judgments).map((j) => [j.judge_date, j.success === 1])),
		checkDates: new Set(checkRows.map((c) => c.judge_date)),
	});
	const todayCheck: CheckView | null = todayCheckRow
		? { judgeDate: today, checkedAt: todayCheckRow.checked_at, note: todayCheckRow.note }
		: null;
	const todayFailed = !todayCheck && rows(dayFail).length > 0;
	// 오늘 체크도 실패도 안 남겼으면 카드가 있을 수 없다.
	const todayCard = todayCheck || todayFailed ? cardOf(today, todayCheck ? "praise" : "roast") : { copy: null, opened: false };
	const yesterdayResult = results[yesterday];
	const yesterdayCard = cardOf(yesterday, yesterdayResult === "success" ? "praise" : "roast");

	return {
		...home,
		goal: goalViewOf(goalRow, today),
		shareId: rows<{ id: string }>(share)[0]?.id ?? null,
		todayCheck,
		todayFailed,
		todayCopy: todayCard.copy,
		todayOpened: todayCard.opened,
		results,
		yesterday: yesterdayResult
			? {
					judgeDate: yesterday,
					result: yesterdayResult,
					copy: yesterdayCard.copy,
					note: yesterdayResult === "success" ? (checkRows.find((c) => c.judge_date === yesterday)?.note ?? null) : null,
					opened: yesterdayCard.opened,
				}
			: null,
	};
}

function emptyHome(today: string): HomeView {
	return { today, goal: null, todayCheck: null, todayFailed: false, todayCopy: null, todayOpened: false, results: {}, yesterday: null, betCounts: { success: 0, fail: 0 }, hasMyBet: false, shareId: null };
}

function betCountsOf(counts: { pick: BetPick; n: number }[]): Record<BetPick, number> {
	const result = { success: 0, fail: 0 };
	for (const c of counts) result[c.pick] = c.n;
	return result;
}

function rows<T>(result: unknown): T[] {
	return ((result as D1Result<T> | undefined)?.results ?? []) as T[];
}
