// GET /api/me — 로그인 상태와 홈·돌려까기 화면에 필요한 값(MeView). 로그인 안 했으면 401.
// 저장된 값만 읽는다. 문구를 새로 만들지 않는다(문구는 POST /api/copy).
// PATCH /api/me — 친구에게 보일 이름 변경. body { displayName }(1~10자). 응답 { ok, user: { displayName } }.

import { isNameAllowed } from "../../copy/index.ts";
import type { CheckView } from "../../shared/check.ts";
import { addDays, judgeDateOf } from "../../shared/day.ts";
import { dayResultsOf, normalizeDisplayName, type MeView, type StoredCopyView } from "../../shared/me.ts";
import { toCopyResult, type CopyDbRow } from "../ai/store.ts";
import type { AppEnv } from "../env.ts";
import { json } from "../http.ts";
import { DEV_USER_ID, getSessionUserId, isLocalDev } from "../session.ts";
import { CURRENT_GOAL_ROUND } from "../goal-round.ts";
import { relationsStatement } from "./friends.ts";
import { GOAL_COLUMNS, goalViewOf, type GoalRow } from "./goal.ts";

interface UserRow {
	display_name: string;
	provider: string | null;
	created_at: number;
}

export async function handleMe(request: Request, env: AppEnv, now = new Date()): Promise<Response> {
	const userId = await getSessionUserId(request, env, now);
	if (!userId) return unauthorized();

	const db = env.DB;
	const today = judgeDateOf(now);
	const yesterday = addDays(today, -1);
	// 1번 왕복으로 다 읽는다.
	const [user, goal, checks, judgments, copies, friends, bets] = await db.batch<unknown>([
		db
			.prepare(
				"SELECT u.display_name, a.provider, u.created_at FROM users u LEFT JOIN accounts a ON a.user_id = u.id WHERE u.id = ? LIMIT 1",
			)
			.bind(userId),
		db.prepare(`SELECT ${GOAL_COLUMNS} FROM goals WHERE user_id = ?`).bind(userId),
		db.prepare("SELECT judge_date, checked_at, note FROM checks WHERE user_id = ?").bind(userId),
		db.prepare("SELECT judge_date, success FROM judgments WHERE user_id = ?").bind(userId),
		db
			.prepare(
				`SELECT judge_date, kind, text, image_id, meme_top, meme_bottom, source, reason, style
				 FROM copies WHERE user_id = ? AND judge_date IN (?, ?)`,
			)
			.bind(userId, today, yesterday),
		relationsStatement(db, userId),
		db
			.prepare(
				`SELECT COUNT(*) AS n FROM bets b JOIN goals g ON g.user_id = b.owner_id
				 WHERE b.owner_id = ? AND b.goal_round = ${CURRENT_GOAL_ROUND}`,
			)
			.bind(userId),
	]);

	const userRow = rows<UserRow>(user)[0];
	if (!userRow) {
		// 개발용 사용자는 DEV 패널이 처음 쓸 때 만들어지므로, 아직 없어도 로그인한 것으로 본다(로컬에서 예시 화면을 둘러보려고).
		if (userId === DEV_USER_ID && isLocalDev(env)) {
			return json({ ok: true, ...emptyMe({ displayName: "개발", provider: null, joinedDate: today }, today) });
		}
		// 탈퇴한 뒤 남은 액세스 토큰
		return unauthorized();
	}

	const me: MeView = {
		...emptyMe(
			{ displayName: userRow.display_name, provider: userRow.provider, joinedDate: judgeDateOf(new Date(userRow.created_at)) },
			today,
		),
		friendCount: rows(friends).length,
		betCount: rows<{ n: number }>(bets)[0]?.n ?? 0,
	};
	const goalRow = rows<GoalRow>(goal)[0];
	if (!goalRow) return json({ ok: true, ...me });

	const checkRows = rows<{ judge_date: string; checked_at: number; note: string | null }>(checks);
	const todayCheckRow = checkRows.find((c) => c.judge_date === today);
	const copyRows = rows<CopyDbRow & { judge_date: string }>(copies);
	const copyOf = (date: string): StoredCopyView | null => {
		const row = copyRows.find((c) => c.judge_date === date);
		return row ? toCopyResult(row) : null;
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
	const todayCopy = copyOf(today);
	const yesterdayRoast = copyOf(yesterday);

	const view: MeView = {
		...me,
		goal: goalViewOf(goalRow, today),
		todayCheck,
		// 오늘 체크를 안 했으면 칭찬이 있을 수 없다.
		todayCopy: todayCheck && todayCopy?.kind === "praise" ? todayCopy : null,
		results,
		yesterdayFail:
			results[yesterday] === "fail"
				? { judgeDate: yesterday, roast: yesterdayRoast?.kind === "roast" ? yesterdayRoast : null }
				: null,
	};
	return json({ ok: true, ...view });
}

/** 이름 변경. 친구 공유 페이지와 AI 문구(베팅한 친구 이름)에 쓰이므로 욕은 막는다. */
export async function handleUpdateMe(request: Request, env: AppEnv, now = new Date()): Promise<Response> {
	const userId = await getSessionUserId(request, env, now);
	if (!userId) return unauthorized();

	const name = await readDisplayName(request);
	if (!name) return json({ ok: false, error: "bad_name" }, { status: 400 });
	if (!isNameAllowed(name)) return json({ ok: false, error: "blocked_name" }, { status: 400 });

	const updated = await env.DB.prepare("UPDATE users SET display_name = ? WHERE id = ? RETURNING display_name")
		.bind(name, userId)
		.first<{ display_name: string }>();
	// 탈퇴한 뒤 남은 토큰(개발용 사용자가 아직 없을 때도)
	if (!updated) return unauthorized();
	return json({ ok: true, user: { displayName: updated.display_name } });
}

async function readDisplayName(request: Request): Promise<string | null> {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return null;
	}
	if (typeof body !== "object" || body === null) return null;
	return normalizeDisplayName((body as Record<string, unknown>).displayName);
}

function emptyMe(user: MeView["user"], today: string): MeView {
	return { user, today, goal: null, todayCheck: null, todayCopy: null, results: {}, yesterdayFail: null, friendCount: 0, betCount: 0 };
}

function rows<T>(result: unknown): T[] {
	return ((result as D1Result<T> | undefined)?.results ?? []) as T[];
}

function unauthorized(): Response {
	return json({ ok: false, error: "unauthorized" }, { status: 401 });
}
