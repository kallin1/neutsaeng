// GET /api/me — 로그인 상태 확인용. 응답 { ok, user: { displayName, provider } }, 로그인 안 했으면 401.
// TODO: 목표·오늘 상태·기록판·남은 날을 붙인다.

import type { AppEnv } from "../env.ts";
import { json } from "../http.ts";
import { DEV_USER_ID, getSessionUserId, isLocalDev } from "../session.ts";

export async function handleMe(request: Request, env: AppEnv): Promise<Response> {
	const userId = await getSessionUserId(request, env);
	if (!userId) return unauthorized();

	const row = await env.DB.prepare(
		"SELECT u.display_name, a.provider FROM users u LEFT JOIN accounts a ON a.user_id = u.id WHERE u.id = ? LIMIT 1",
	)
		.bind(userId)
		.first<{ display_name: string; provider: string | null }>();
	if (row) return json({ ok: true, user: { displayName: row.display_name, provider: row.provider } });

	// 개발용 사용자는 DEV 패널이 처음 쓸 때 만들어지므로, 아직 없어도 로그인한 것으로 본다(로컬에서 예시 화면을 둘러보려고).
	if (userId === DEV_USER_ID && isLocalDev(env)) return json({ ok: true, user: { displayName: "개발", provider: null } });
	// 탈퇴한 뒤 남은 액세스 토큰
	return unauthorized();
}

function unauthorized(): Response {
	return json({ ok: false, error: "unauthorized" }, { status: 401 });
}
