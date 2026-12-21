import type { AppEnv } from "../env.ts";
import { recordShare } from "../metrics.ts";

/** /s/:id — 친구 목표 공유 페이지. 지금은 웹앱(index.html)을 그대로 돌려준다. 로그인 없이 열린다. */
export async function handleShare(request: Request, env: AppEnv, url: URL): Promise<Response> {
	// TODO: share_links 에서 id 를 찾아 OG 메타(title/description/image)를 index.html 에 주입한다.
	//       제목은 "민지의 늦생: 하루 30분 운동"처럼 사람과 목표가 보이게. (HTMLRewriter 로 <head> 에 meta 추가)
	//       보이는 정보는 닉네임, 목표, 기록판, 남은 날, 베팅 수뿐.
	// 공유 증폭(K) 계산용 열람 수. 링크 생성·가입 연결은 공유 API 가 생기면 그 핸들러에서 recordShare 를 부른다.
	recordShare(env, "view");
	// "/" 로 요청해야 index.html 이 나온다("/index.html" 은 "/" 로 리다이렉트됨).
	return env.ASSETS.fetch(new Request(new URL("/", url), { headers: request.headers }));
}
