/** JSON 응답을 만든다. */
export function json(data: unknown, init: ResponseInit = {}): Response {
	const headers = new Headers(init.headers);
	if (!headers.has("content-type")) headers.set("content-type", "application/json; charset=utf-8");
	if (!headers.has("cache-control")) headers.set("cache-control", "no-store");
	return new Response(JSON.stringify(data), { ...init, headers });
}

/** JSON 404 */
export function notFound(): Response {
	return json({ ok: false, error: "not_found" }, { status: 404 });
}
