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
 * 모든 응답에 붙이는 보안 헤더. 정적 파일은 public/_headers 가 같은 값을 붙인다.
 * - iframe 금지(클릭재킹): X-Frame-Options, CSP frame-ancestors. CSP 는 frame-ancestors 만 둔다(스크립트·글꼴 출처를 막지 않게).
 * - 내용 형식 추측 금지: X-Content-Type-Options.
 * - 다른 사이트로 갈 때 주소의 경로(공유 링크 id 등)를 넘기지 않음: Referrer-Policy.
 * - https 로만 접속: Strict-Transport-Security(1년). http(로컬 개발)에서는 브라우저가 무시한다.
 */
export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
	"x-frame-options": "DENY",
	"content-security-policy": "frame-ancestors 'none'",
	"x-content-type-options": "nosniff",
	"referrer-policy": "strict-origin-when-cross-origin",
	"strict-transport-security": "max-age=31536000",
};

/** Worker 가 내는 응답에 SECURITY_HEADERS 를 붙인다. 받은 응답의 헤더가 잠겨 있을 수 있어 새 응답으로 만든다. */
export function withSecurityHeaders(res: Response): Response {
	const headers = new Headers(res.headers);
	for (const [name, value] of Object.entries(SECURITY_HEADERS)) headers.set(name, value);
	return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

/** JSON 404 */
export function notFound(): Response {
	return json({ ok: false, error: "not_found" }, { status: 404 });
}
