// POST /api/home-timing — 접속부터 홈이 보일 때까지 걸린 시간을 센다(src/web/homeTiming.ts).
// 아무나 부를 수 있고 사용자와 연결하지 않으므로 세션을 보지 않는다. 값은 정해 둔 범위만 받는다.

import type { AppEnv } from "../env.ts";
import { type HomeTimingEvent, recordHomeTiming } from "../metrics.ts";

const MAX_BODY_CHARS = 256;
/** 이보다 오래 걸린 값은 기기가 잠들었던 것으로 보고 버린다. */
const MAX_MS = 60_000;
const MAX_REQUESTS = 50;

export async function handleHomeTiming(request: Request, env: AppEnv): Promise<Response> {
	const timing = parseHomeTiming(await request.text().catch(() => ""));
	if (timing) recordHomeTiming(env, timing);
	return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}

export function parseHomeTiming(text: string): HomeTimingEvent | null {
	if (text.length > MAX_BODY_CHARS) return null;
	let body: unknown;
	try {
		body = JSON.parse(text);
	} catch {
		return null;
	}
	if (typeof body !== "object" || body === null) return null;
	const { ms, session, requests } = body as Record<string, unknown>;
	if (session !== "valid" && session !== "refreshed") return null;
	if (!isCount(ms, MAX_MS) || !isCount(requests, MAX_REQUESTS)) return null;
	return { ms, session, requests };
}

function isCount(v: unknown, max: number): v is number {
	return typeof v === "number" && Number.isInteger(v) && v > 0 && v <= max;
}
