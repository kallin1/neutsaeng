// GET /api/me — 로그인 상태와 계정 정보(AccountView). 로그인 안 했으면 401. 홈 데이터는 GET /api/home.
// PATCH /api/me — 친구에게 보일 이름 변경. body { displayName }(1~10자). 응답 { ok, user: { displayName } }.

import { isNameAllowed } from "../../copy/index.ts";
import { judgeDateOf } from "../../shared/day.ts";
import { normalizeDisplayName, type AccountView } from "../../shared/me.ts";
import type { AppEnv } from "../env.ts";
import { json } from "../http.ts";
import { getSessionUserId } from "../session.ts";

export async function handleMe(request: Request, env: AppEnv, now = new Date()): Promise<Response> {
	const userId = await getSessionUserId(request, env, now);
	if (!userId) return unauthorized();

	const user = await loadAccountView(env.DB, userId);
	// 탈퇴한 뒤 남은 액세스 토큰
	return user ? json({ ok: true, user }) : unauthorized();
}

/** 계정 정보. 탈퇴해 사용자가 없으면 null. userId 는 반드시 세션 사용자여야 한다. */
export async function loadAccountView(db: D1Database, userId: string): Promise<AccountView | null> {
	const row = await db.prepare(
		"SELECT u.display_name, a.provider, u.created_at FROM users u LEFT JOIN accounts a ON a.user_id = u.id WHERE u.id = ? LIMIT 1",
	)
		.bind(userId)
		.first<{ display_name: string; provider: AccountView["provider"]; created_at: number }>();
	if (!row) return null;
	return { displayName: row.display_name, provider: row.provider, joinedDate: judgeDateOf(new Date(row.created_at)) };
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
	// 탈퇴한 뒤 남은 토큰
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

function unauthorized(): Response {
	return json({ ok: false, error: "unauthorized" }, { status: 401 });
}
