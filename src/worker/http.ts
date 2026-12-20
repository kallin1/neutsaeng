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

/** JSON 404 */
export function notFound(): Response {
	return json({ ok: false, error: "not_found" }, { status: 404 });
}
