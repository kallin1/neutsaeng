import type { AppEnv } from "../env.ts";
import { notFound } from "../http.ts";

/** /auth/* */
export async function handleAuth(_request: Request, _env: AppEnv, _url: URL): Promise<Response> {
	// TODO: GET  /auth/kakao, /auth/kakao/callback     카카오 OAuth 로그인
	// TODO: GET  /auth/google, /auth/google/callback   구글 OAuth 로그인
	// TODO: 세션 발급 — 짧은 액세스 토큰(SESSION_SIGNING_KEY 서명) + refresh_sessions 에 해시 저장
	// TODO: POST /auth/refresh                         세션 갱신(리프레시 토큰 회전)
	// TODO: POST /auth/logout                          세션 폐기
	// TODO: POST /auth/withdraw                        탈퇴 — users 삭제(CASCADE), 카카오 연결 끊기(KAKAO_ADMIN_KEY)
	return notFound();
}
