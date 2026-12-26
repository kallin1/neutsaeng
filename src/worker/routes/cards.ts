// GET /api/cards — 받은 카드 목록(CardsView). 로그인 안 했으면 401.
// 저장된 카드만 읽는다. 지난 날 문구를 새로 만들지 않는다(어제 돌려까기는 화면이 POST /api/copy 로 받는다).

import type { CardsView } from "../../shared/cards.ts";
import { addDays, judgeDateOf } from "../../shared/day.ts";
import { dayResultsOf } from "../../shared/home.ts";
import { toCopyResult, type CopyDbRow } from "../ai/store.ts";
import type { AppEnv } from "../env.ts";
import { json } from "../http.ts";
import { getSessionUserId } from "../session.ts";

export async function handleCards(request: Request, env: AppEnv, now = new Date()): Promise<Response> {
	const userId = await getSessionUserId(request, env, now);
	if (!userId) return unauthorized();

	const db = env.DB;
	const today = judgeDateOf(now);
	const yesterday = addDays(today, -1);
	const [user, goal, checks, judgments, copies] = await db.batch<unknown>([
		db.prepare("SELECT 1 FROM users WHERE id = ?").bind(userId),
		db.prepare("SELECT text, start_date, end_date FROM goals WHERE user_id = ?").bind(userId),
		db.prepare("SELECT judge_date, note FROM checks WHERE user_id = ?").bind(userId),
		db.prepare("SELECT judge_date, success FROM judgments WHERE user_id = ?").bind(userId),
		db
			.prepare(
				`SELECT judge_date, kind, text, image_id, meme_top, meme_bottom, source, reason, style, opened
				 FROM copies WHERE user_id = ? ORDER BY judge_date DESC`,
			)
			.bind(userId),
	]);

	// 탈퇴한 뒤 남은 액세스 토큰
	if (rows(user).length === 0) return unauthorized();

	const goalRow = rows<{ text: string; start_date: string; end_date: string }>(goal)[0];
	if (!goalRow) return json({ ok: true, today, startDate: null, goalText: null, cards: [], pendingRoast: null } satisfies CardsView & { ok: true });

	const notes = new Map(rows<{ judge_date: string; note: string | null }>(checks).map((c) => [c.judge_date, c.note]));
	const copyRows = rows<CopyDbRow & { judge_date: string; opened: number }>(copies).filter(
		(c) => c.judge_date >= goalRow.start_date && c.judge_date <= goalRow.end_date,
	);
	const results = dayResultsOf({
		startDate: goalRow.start_date,
		endDate: goalRow.end_date,
		today,
		judgments: new Map(rows<{ judge_date: string; success: number }>(judgments).map((j) => [j.judge_date, j.success === 1])),
		checkDates: new Set(notes.keys()),
	});

	const view: CardsView = {
		today,
		startDate: goalRow.start_date,
		goalText: goalRow.text,
		cards: copyRows.map((c) => ({
			judgeDate: c.judge_date,
			copy: toCopyResult(c),
			note: c.kind === "praise" ? (notes.get(c.judge_date) ?? null) : null,
			opened: c.opened === 1,
		})),
		pendingRoast: results[yesterday] === "fail" && !copyRows.some((c) => c.judge_date === yesterday) ? yesterday : null,
	};
	return json({ ok: true, ...view });
}

function rows<T>(result: unknown): T[] {
	return ((result as D1Result<T> | undefined)?.results ?? []) as T[];
}

function unauthorized(): Response {
	return json({ ok: false, error: "unauthorized" }, { status: 401 });
}
