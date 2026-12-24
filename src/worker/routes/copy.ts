// POST /api/copy — 문구 받기(배포용). 체크 저장과는 별도 요청이라 문구가 실패해도 체크는 남는다.
//   body { judgeDate?: "YYYY-MM-DD", settle?: true }  judgeDate 없으면 오늘(칭찬), 어제를 주면 어제 돌려까기.
//   settle: 화면이 기다리다 포기했다. AI 없이 지금 정해 저장하고 그 문구를 준다(보인 문구 = 다시 열었을 때 문구).
//   응답 { ok, judgeDate, copy }  copy 가 null 이면 보여줄 문구 없음(아직 체크 안 했고 판정 전 등).

import { addDays, judgeDateOf } from "../../shared/day.ts";
import { getCopy } from "../ai/copy.ts";
import { aiDepsFromEnv } from "../ai/deps.ts";
import type { AppEnv } from "../env.ts";
import { json } from "../http.ts";
import { getSessionUserId } from "../session.ts";

export async function handleCopy(request: Request, env: AppEnv): Promise<Response> {
	const userId = await getSessionUserId(request, env);
	if (!userId) return json({ ok: false, error: "unauthorized" }, { status: 401 });

	const now = new Date();
	const today = judgeDateOf(now);
	const body = await readBody(request);
	const judgeDate = typeof body.judgeDate === "string" ? body.judgeDate : today;
	// 오늘 칭찬과 어제 돌려까기만 받는다(판정일은 서버 시각 기준).
	if (judgeDate !== today && judgeDate !== addDays(today, -1)) {
		return json({ ok: false, error: "bad_judge_date" }, { status: 400 });
	}

	const copy = await getCopy(aiDepsFromEnv(env, now), userId, judgeDate, { settle: body.settle === true });
	return json({ ok: true, judgeDate, copy });
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
	try {
		const v: unknown = await request.json();
		return typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};
	} catch {
		return {};
	}
}
