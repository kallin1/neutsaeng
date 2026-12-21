// GET /api/share — 내 공유 링크(목표를 등록할 때 만들고, 빠졌으면 여기서 만든다). 목표가 없으면 404. 응답 { ok, shareId }.
// GET /api/share/:id — 공유 페이지 데이터. 로그인 없이 열린다. 응답 { ok, ...ShareView }. 없는 링크면 404.
// /s/:id — 친구 목표 공유 페이지(웹앱 index.html).

import { daysLeft, judgeDateOf } from "../../shared/day.ts";
import { dayResultsOf } from "../../shared/me.ts";
import { isShareId, type MyShareLink, type ShareView } from "../../shared/share.ts";
import { touchLastSeen } from "../ai/store.ts";
import type { AppEnv } from "../env.ts";
import { json, notFound } from "../http.ts";
import { recordShare } from "../metrics.ts";
import { getSessionUserId, toBase64Url } from "../session.ts";

export async function handleMyShare(request: Request, env: AppEnv, now = new Date()): Promise<Response> {
	const userId = await getSessionUserId(request, env, now);
	if (!userId) return json({ ok: false, error: "unauthorized" }, { status: 401 });

	const db = env.DB;
	await touchLastSeen(db, userId, judgeDateOf(now)).catch(() => undefined);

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
}

export async function handleGetShare(request: Request, env: AppEnv, shareId: string, now = new Date()): Promise<Response> {
	if (!isShareId(shareId)) return notFound();

	const db = env.DB;
	const today = judgeDateOf(now);
	const viewerId = await getSessionUserId(request, env, now);
	const touched = viewerId ? touchLastSeen(db, viewerId, today).catch(() => undefined) : undefined;

	const owner = "(SELECT user_id FROM share_links WHERE id = ?)";
	// 1번 왕복으로 다 읽는다.
	const [ownerRes, checksRes, judgmentsRes] = await db.batch<unknown>([
		db
			.prepare(
				`SELECT u.display_name, g.text, g.start_date, g.end_date
				 FROM share_links s JOIN users u ON u.id = s.user_id JOIN goals g ON g.user_id = s.user_id
				 WHERE s.id = ?`,
			)
			.bind(shareId),
		db.prepare(`SELECT judge_date FROM checks WHERE user_id = ${owner}`).bind(shareId),
		db.prepare(`SELECT judge_date, success FROM judgments WHERE user_id = ${owner}`).bind(shareId),
	]);
	await touched;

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
	};
	return json({ ok: true, ...view });
}

/** /s/:id — 친구 목표 공유 페이지. 지금은 웹앱(index.html)을 그대로 돌려준다. 로그인 없이 열린다. */
export async function handleShare(request: Request, env: AppEnv, url: URL): Promise<Response> {
	// TODO: share_links 에서 id 를 찾아 OG 메타(title/description/image)를 index.html 에 주입한다.
	//       제목은 "민지의 늦생: 하루 30분 운동"처럼 사람과 목표가 보이게. (HTMLRewriter 로 <head> 에 meta 추가)
	//       보이는 정보는 닉네임, 목표, 기록판, 남은 날, 베팅 수뿐.
	// 공유 증폭(K) 계산용 열람 수.
	recordShare(env, "view");
	// "/" 로 요청해야 index.html 이 나온다("/index.html" 은 "/" 로 리다이렉트됨).
	return env.ASSETS.fetch(new Request(new URL("/", url), { headers: request.headers }));
}

/** 추측할 수 없는 무작위 ID(base64url 16바이트, 22자) */
function newShareId(): string {
	return toBase64Url(crypto.getRandomValues(new Uint8Array(16)));
}

function rows<T>(result: unknown): T[] {
	return ((result as D1Result<T> | undefined)?.results ?? []) as T[];
}
