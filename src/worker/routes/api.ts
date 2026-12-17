import { judgeDateOf } from "../../shared/day.ts";
import type { AppEnv } from "../env.ts";
import { json, notFound } from "../http.ts";

/** /api/* */
export async function handleApi(request: Request, _env: AppEnv, url: URL): Promise<Response> {
	if (url.pathname === "/api/health" && request.method === "GET") {
		return json({ ok: true, judgeDate: judgeDateOf(new Date()) });
	}

	// TODO: GET  /api/me            내 정보·목표·오늘 상태
	// TODO: PUT  /api/goal          목표 설정·수정
	// TODO: POST /api/check         오늘 체크(하루 1회) → 칭찬 문구 생성
	// TODO: GET  /api/copy/today    오늘 보여줄 문구(안 했으면 돌려까기)
	// TODO: GET  /api/result        시즌 결과
	// TODO: POST /api/share         공유 링크 만들기
	return notFound();
}
