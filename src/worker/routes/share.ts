// GET /api/share — 내 공유 링크(목표를 등록할 때 만들고, 빠졌으면 여기서 만든다)
//   - 정상: 200 { ok, shareId }
//   - 비로그인: 401
//   - 존재하지 않는 목표: 404
// GET /api/share/:id — 공유 페이지 데이터, 로그인 없이 열린다
//   - 정상: 200 { ok, ...ShareView }
//   - 존재하지 않는 링크: 404
// POST /api/share/:id/view — 남의 링크를 연 기록 남기기
//   - 정상: 200 { ok, ...MyBetOnShare }
//   - 비로그인: 401
//   - 존재하지 않는 링크: 404
// /s/:id — 친구 목표 공유 페이지(웹앱 index.html + 링크 미리보기 OG 메타)

import { daysLeft, judgeDateOf } from "../../shared/day.ts";
import { dayResultsOf } from "../../shared/me.ts";
import { isShareId, type MyBetOnShare, type MyShareLink, type ShareView } from "../../shared/share.ts";
import type { AppEnv } from "../env.ts";
import { CURRENT_GOAL_ROUND } from "../goal-round.ts";
import { json, notFound } from "../http.ts";
import { recordShare } from "../metrics.ts";
import { shareMetaOf, shareMetaTags, type ShareMeta } from "../og.ts";
import { getSessionUserId, toBase64Url } from "../session.ts";
import { betCountsOf, betViewOf, type BetRow } from "./bets.ts";

export async function handleMyShare(request: Request, env: AppEnv, now = new Date()): Promise<Response> {
	const userId = await getSessionUserId(request, env, now);
	if (!userId) return json({ ok: false, error: "unauthorized" }, { status: 401 });

	const db = env.DB;
	const select = db.prepare("SELECT id FROM share_links WHERE user_id = ?").bind(userId);
	let link = await select.first<{ id: string }>();
	if (!link) {
		// 목표 등록 때 못 만든 링크(0009 를 코드보다 먼저 적용한 사이에 등록한 목표)도 여기서 만들어, 적용 순서에 기대지 않는다.
		const [created, found] = await db.batch<{ id: string }>([createShareLinkStmt(db, userId, now.getTime()), select]);
		if ((created?.meta.changes ?? 0) > 0) recordShare(env, "link_created");
		link = found?.results[0] ?? null;
	}
	if (!link) return json({ ok: false, error: "no_goal" }, { status: 404 });
	const body: MyShareLink = { shareId: link.id };
	return json({ ok: true, ...body });
}

/**
 * 목표가 있고 링크가 아직 없을 때만 만든다(목표 등록과 같은 batch, 내 링크 조회에서 빠진 링크).
 * ON CONFLICT 대신 NOT EXISTS: 0009 의 UNIQUE 인덱스보다 코드가 먼저 배포돼도 돌게.
 */
export function createShareLinkStmt(db: D1Database, userId: string, at: number): D1PreparedStatement {
	return db
		.prepare(
			`INSERT INTO share_links (id, user_id, created_at)
			 SELECT ?, g.user_id, ? FROM goals g
			 WHERE g.user_id = ? AND NOT EXISTS (SELECT 1 FROM share_links s WHERE s.user_id = g.user_id)`,
		)
		.bind(newShareId(), at, userId);
}

interface OwnerRow {
	display_name: string;
	text: string;
	start_date: string;
	end_date: string;
	bet_deadline_date: string | null;
}

export async function handleGetShare(env: AppEnv, shareId: string, now = new Date()): Promise<Response> {
	if (!isShareId(shareId)) return notFound();

	const db = env.DB;
	const today = judgeDateOf(now);

	const owner = "(SELECT user_id FROM share_links WHERE id = ?)";
	// 1번 왕복으로 다 읽는다.
	const [ownerRes, checksRes, judgmentsRes, betsRes] = await db.batch<unknown>([
		db
			.prepare(
				`SELECT u.display_name, g.text, g.start_date, g.end_date, g.bet_deadline_date
				 FROM share_links s JOIN users u ON u.id = s.user_id JOIN goals g ON g.user_id = s.user_id
				 WHERE s.id = ?`,
			)
			.bind(shareId),
		db.prepare(`SELECT judge_date FROM checks WHERE user_id = ${owner}`).bind(shareId),
		db.prepare(`SELECT judge_date, success FROM judgments WHERE user_id = ${owner}`).bind(shareId),
		db
			.prepare(
				`SELECT b.pick, COUNT(*) AS n
				 FROM share_links s JOIN goals g ON g.user_id = s.user_id
				 JOIN bets b ON b.owner_id = s.user_id AND b.goal_round = ${CURRENT_GOAL_ROUND}
				 WHERE s.id = ? GROUP BY b.pick`,
			)
			.bind(shareId),
	]);

	const row = rows<OwnerRow>(ownerRes)[0];
	if (!row) return notFound();

	const checkDates = new Set(rows<{ judge_date: string }>(checksRes).map((c) => c.judge_date));
	const judgments = new Map(rows<{ judge_date: string; success: number }>(judgmentsRes).map((j) => [j.judge_date, j.success === 1]));
	const view: ShareView = {
		displayName: row.display_name,
		goal: { text: row.text, startDate: row.start_date, endDate: row.end_date },
		today,
		results: dayResultsOf({ startDate: row.start_date, endDate: row.end_date, today, judgments, checkDates }),
		todayDone: checkDates.has(today),
		daysLeft: daysLeft(now),
		betDeadlineDate: row.bet_deadline_date,
		betCounts: betCountsOf(rows(betsRes)),
	};
	return json({ ok: true, ...view });
}

// 조회(GET)는 로그인 없이 열려 만료된 토큰을 갱신하지 않으므로, 기록은 인증 요청으로 따로 받는다.
export async function handleShareView(request: Request, env: AppEnv, shareId: string, now = new Date()): Promise<Response> {
	if (!isShareId(shareId)) return notFound();
	const viewerId = await getSessionUserId(request, env, now);
	if (!viewerId) return json({ ok: false, error: "unauthorized" }, { status: 401 });

	const db = env.DB;
	// 탈퇴 뒤 남은 토큰이나 개발용 사용자는 users 조인으로 걸러 외래 키 오류를 막는다.
	const [, link, bet] = await db.batch<unknown>([
		db
			.prepare(
				`INSERT OR IGNORE INTO views (viewer_id, owner_id, first_viewed_at)
				 SELECT u.id, s.user_id, ? FROM share_links s JOIN users u ON u.id = ?
				 WHERE s.id = ? AND s.user_id <> u.id`,
			)
			.bind(now.getTime(), viewerId, shareId),
		db.prepare("SELECT 1 AS found FROM share_links WHERE id = ?").bind(shareId),
		db
			.prepare(
				`SELECT b.pick, b.updated_at
				 FROM share_links s JOIN goals g ON g.user_id = s.user_id
				 JOIN bets b ON b.owner_id = s.user_id AND b.bettor_id = ? AND b.goal_round = ${CURRENT_GOAL_ROUND}
				 WHERE s.id = ?`,
			)
			.bind(viewerId, shareId),
	]);
	if (!link?.results[0]) return notFound();
	const myBet = rows<BetRow>(bet)[0];
	const body: MyBetOnShare = { myBet: myBet ? betViewOf(myBet) : null };
	return json({ ok: true, ...body });
}

/**
 * /s/:id — 친구 목표 공유 페이지. 웹앱(index.html)에 링크 미리보기용 og:title·og:description 을 넣어 돌려준다.
 * 로그인 없이 열린다. 링크가 없거나 조회가 실패하면 index.html 을 그대로 준다(화면이 없는 링크를 안내한다).
 */
export async function handleShare(request: Request, env: AppEnv, url: URL): Promise<Response> {
	// 공유 증폭(K) 계산용 열람 수.
	recordShare(env, "view");
	// "/" 로 요청해야 index.html 이 나온다("/index.html" 은 "/" 로 리다이렉트됨).
	const page = await env.ASSETS.fetch(new Request(new URL("/", url), { headers: request.headers }));

	const shareId = url.pathname.slice("/s/".length);
	const meta = isShareId(shareId) ? await shareMetaFor(env.DB, shareId).catch(() => null) : null;
	if (!meta || !page.ok) return page;

	const tags = shareMetaTags(meta);
	const res = new HTMLRewriter()
		.on("head", {
			element(head) {
				head.append(tags, { html: true });
			},
		})
		.transform(page);
	// 링크마다 내용이 달라 index.html 의 ETag 로 다시 쓰면 다른 사람 메타가 남을 수 있다.
	const headers = new Headers(res.headers);
	headers.delete("etag");
	return new Response(res.body, { status: res.status, headers });
}

/** 공유 링크의 미리보기 메타. 링크가 없으면 null. */
export async function shareMetaFor(db: D1Database, shareId: string): Promise<ShareMeta | null> {
	const row = await db
		.prepare(
			`SELECT u.display_name, g.text
			 FROM share_links s JOIN users u ON u.id = s.user_id JOIN goals g ON g.user_id = s.user_id
			 WHERE s.id = ?`,
		)
		.bind(shareId)
		.first<{ display_name: string; text: string }>();
	return row ? shareMetaOf({ displayName: row.display_name, goal: row.text }) : null;
}

/** 추측할 수 없는 무작위 ID(base64url 16바이트, 22자) */
function newShareId(): string {
	return toBase64Url(crypto.getRandomValues(new Uint8Array(16)));
}

function rows<T>(result: unknown): T[] {
	return ((result as D1Result<T> | undefined)?.results ?? []) as T[];
}
