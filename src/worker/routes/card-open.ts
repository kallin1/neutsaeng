// POST /api/cards/open — 받은 카드를 눌러 열었다고 남긴다. body { judgeDate, kind }
// 이미 연 카드거나 저장된 카드가 없으면(문구를 못 받아 화면이 공용 문구를 보여준 때) 바꾸지 않고 200.
//   - 잘못된 요청: 400
//   - 비로그인: 401

import type { AppEnv } from "../env.ts";
import { json } from "../http.ts";
import { getSessionUserId } from "../session.ts";

export async function handleOpenCard(request: Request, env: AppEnv, now = new Date()): Promise<Response> {
	const userId = await getSessionUserId(request, env, now);
	if (!userId) return fail(401, "unauthorized");

	const card = await readCard(request);
	if (!card) return fail(400, "bad_card");

	await env.DB.prepare("UPDATE copies SET opened = 1 WHERE user_id = ? AND judge_date = ? AND kind = ? AND opened = 0")
		.bind(userId, card.judgeDate, card.kind)
		.run();
	return json({ ok: true });
}

async function readCard(request: Request): Promise<{ judgeDate: string; kind: "praise" | "roast" } | null> {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return null;
	}
	if (typeof body !== "object" || body === null) return null;
	const { judgeDate, kind } = body as Record<string, unknown>;
	if (typeof judgeDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(judgeDate)) return null;
	return kind === "praise" || kind === "roast" ? { judgeDate, kind } : null;
}

function fail(status: number, error: string): Response {
	return json({ ok: false, error }, { status });
}
