import type { AppEnv } from "../env.ts";
import { notFound } from "../http.ts";

/** /auth/* */
export async function handleAuth(_request: Request, _env: AppEnv, _url: URL): Promise<Response> {
	// TODO: GET  /auth/kakao, /auth/kakao/callback     카카오 OAuth 로그인
	// TODO: GET  /auth/google, /auth/google/callback   구글 OAuth 로그인
	//       카카오톡 등 인앱 브라우저에서는 구글이 막히므로(disallowed_useragent) 외부 브라우저로 넘긴다.
	// TODO: 가입 확인 — 만 14세 이상, 약관·개인정보 동의(AI 문구용 데이터가 OpenAI(국외)로 전송됨 고지)
	// TODO: 세션 발급 — 짧은 액세스 토큰(SESSION_SIGNING_KEY 서명) + refresh_sessions 에 해시 저장
	//       쿠키는 HttpOnly·Secure·SameSite
	// TODO: POST /auth/refresh                         세션 갱신(리프레시 토큰 회전)
	// TODO: POST /auth/logout                          로그아웃 — 세션만 폐기, 기록은 그대로
	// TODO: POST /auth/withdraw                        탈퇴 — users 삭제(CASCADE: 목표·기록·베팅·카드), 소셜 연결 해제
	return notFound();
}
