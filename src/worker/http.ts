/** JSON 응답을 만든다. */
export function json(data: unknown, init: ResponseInit = {}): Response {
	const headers = new Headers(init.headers);
	if (!headers.has("content-type")) headers.set("content-type", "application/json; charset=utf-8");
	if (!headers.has("cache-control")) headers.set("cache-control", "no-store");
	return new Response(JSON.stringify(data), { ...init, headers });
}

/** 302 이동. location 은 우리 경로나 제공자 주소처럼 코드에서 정한 값만 넣는다. */
export function redirect(location: string, setCookies: readonly string[] = []): Response {
	const headers = new Headers({ location, "cache-control": "no-store" });
	for (const c of setCookies) headers.append("set-cookie", c);
	return new Response(null, { status: 302, headers });
}

/**
 * 다른 사이트가 우리 화면을 iframe 에 넣지 못하게 한다(클릭재킹). 정적 파일은 public/_headers 가 같은 값을 붙인다.
 * CSP 는 frame-ancestors 만 둔다(스크립트·글꼴 출처를 막지 않게).
 */
export const FRAME_HEADERS: Readonly<Record<string, string>> = {
	"x-frame-options": "DENY",
	"content-security-policy": "frame-ancestors 'none'",
};

/** Worker 가 내는 응답에 FRAME_HEADERS 를 붙인다. 받은 응답의 헤더가 잠겨 있을 수 있어 새 응답으로 만든다. */
export function withFrameHeaders(res: Response): Response {
	const headers = new Headers(res.headers);
	for (const [name, value] of Object.entries(FRAME_HEADERS)) headers.set(name, value);
	return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

/** JSON 404 */
export function notFound(): Response {
	return json({ ok: false, error: "not_found" }, { status: 404 });
}
