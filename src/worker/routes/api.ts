import { judgeDateOf } from "../../shared/day.ts";
import type { AppEnv } from "../env.ts";
import { json, notFound } from "../http.ts";

/** /api/* */
export async function handleApi(request: Request, _env: AppEnv, url: URL): Promise<Response> {
	if (url.pathname === "/api/health" && request.method === "GET") {
		return json({ ok: true, judgeDate: judgeDateOf(new Date()) });
	}

	// TODO: health 외 모든 핸들러는 세션 서명 확인 → 대상 user_id 가 세션 사용자와 같은지 확인 → 처리.
	//       D1 에는 행 단위 권한이 없어 이 검사가 유일한 경계다.
	// TODO: GET  /api/me            내 정보·목표·오늘 상태
	// TODO: PUT  /api/goal          목표 설정·수정
	// TODO: POST /api/check         오늘 체크 저장만(1인 1일 1회, 중복이면 기존 값 반환). 판정일은 서버 시각으로.
	// TODO: POST /api/copy          오늘 문구 — 체크와 별도 요청이라 문구가 실패해도 체크는 남는다.
	//                               copies 에 있으면 그대로 반환(재생성 금지), 없으면 생성 후 저장.
	// TODO: GET  /api/result        시즌 결과
	// TODO: POST /api/share         공유 링크 만들기
	// 판정(judgments)을 쓰는 API 는 만들지 않는다 — 판정 확정은 cron 만 한다.
	return notFound();
}
