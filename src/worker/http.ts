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
 * http:// 로 들어온 요청을 https 로 보낸다. 운영 주소(APP_ORIGIN)가 https 일 때만(로컬 개발은 http 그대로).
 * 쿠키는 Secure 라 http 에서는 실리지 않아 로그인이 풀린 것처럼 보이기 때문이다.
 * 308 이라 POST 도 방식과 본문을 유지한 채 다시 보낸다. 정적 화면은 index.html 이 같은 일을 한다.
 */
export function httpsRedirect(url: URL, appOrigin: string): Response | null {
	if (url.protocol !== "http:" || !appOrigin.startsWith("https://")) return null;
	const location = new URL(url.pathname + url.search, appOrigin).toString();
	return new Response(null, { status: 308, headers: { location, "cache-control": "no-store" } });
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

/**
 * 상태를 바꾸는 요청이 우리 화면에서 왔는지 본다(CSRF 방어). /auth 와 /api 가 같이 쓴다.
 * SameSite=Lax 쿠키가 이미 다른 사이트의 POST 에는 실리지 않지만 한 번 더 확인한다.
 * Origin 이 없는 요청(브라우저 밖)은 쿠키도 없으므로 통과시킨다.
 */
export function isSameOrigin(request: Request, appOrigin: string): boolean {
	const origin = request.headers.get("origin");
	return origin === null || origin === appOrigin;
}

/** 조회만 하는 요청 방식. 이 밖의 방식은 Origin 을 확인한다. */
export function isReadOnlyMethod(method: string): boolean {
	return method === "GET" || method === "HEAD" || method === "OPTIONS";
}

/** JSON 403 */
export function forbidden(): Response {
	return json({ ok: false, error: "forbidden" }, { status: 403 });
}

/** JSON 404 */
export function notFound(): Response {
	return json({ ok: false, error: "not_found" }, { status: 404 });
}
