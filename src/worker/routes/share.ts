import type { AppEnv } from "../env.ts";

/** /s/:id — 공유 링크. 지금은 웹앱(index.html)을 그대로 돌려준다. */
export async function handleShare(request: Request, env: AppEnv, url: URL): Promise<Response> {
	// TODO: share_links 에서 id 를 찾아 결과를 읽고, OG 메타(title/description/image)를 index.html 에 주입한다.
	//       (HTMLRewriter 로 <head> 에 meta 태그 추가)
	// "/" 로 요청해야 index.html 이 나온다("/index.html" 은 "/" 로 리다이렉트됨).
	return env.ASSETS.fetch(new Request(new URL("/", url), { headers: request.headers }));
}
