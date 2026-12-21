// POST /api/client-error — 브라우저에서 난 오류를 센다(알림 10). 로그인 전 화면에서도 나므로 세션 없이 받는다.
// 오류 메시지는 저장하지 않는다: 화면 값(목표·이름)이 메시지에 섞일 수 있어서. 이름·위치·화면만 남긴다.
// 아무나 부를 수 있으니 값은 정해 둔 모양으로 잘라 넣고, 칸 값 종류가 늘어나지 않게 한다.

import type { AppEnv } from "../env.ts";
import { recordFrontendError, routeLabel } from "../metrics.ts";

const MAX_BODY_BYTES = 2_048;

export async function handleClientError(request: Request, env: AppEnv): Promise<Response> {
	const report = await readReport(request);
	if (report) recordFrontendError(env, report);
	// 보고가 이상해도 브라우저가 다시 보내거나 오류를 띄우지 않게 항상 204.
	return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}

export interface ClientErrorReport {
	route: string;
	name: string;
	where: string;
}

async function readReport(request: Request): Promise<ClientErrorReport | null> {
	const len = Number(request.headers.get("content-length") ?? "0");
	if (len > MAX_BODY_BYTES) return null;
	let body: unknown;
	try {
		const text = await request.text();
		if (text.length > MAX_BODY_BYTES) return null;
		body = JSON.parse(text);
	} catch {
		return null;
	}
	return parseReport(body);
}

export function parseReport(body: unknown): ClientErrorReport | null {
	if (typeof body !== "object" || body === null) return null;
	const { route, name, where } = body as Record<string, unknown>;
	return {
		route: routeLabel(typeof route === "string" ? route : ""),
		name: errorName(name),
		where: sourceLocation(where),
	};
}

/** TypeError 같은 오류 종류 이름만. 영문·숫자 32자. */
function errorName(v: unknown): string {
	return typeof v === "string" && /^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(v) ? v : "Unknown";
}

/**
 * "assets/index-abc123.js:1:2345" 같은 파일:줄:칸. 파일 이름만 남기고 주소·쿼리(개발 서버의 ?t=…)는 지운다.
 * 모양이 다르면 "unknown".
 */
function sourceLocation(v: unknown): string {
	if (typeof v !== "string") return "unknown";
	const m = /([A-Za-z0-9_.-]{1,80}\.(?:js|mjs|tsx?))(?:\?[^\s:]*)?:(\d{1,7})(?::(\d{1,7}))?/.exec(v);
	if (!m) return "unknown";
	return m[3] ? `${m[1]}:${m[2]}:${m[3]}` : `${m[1]}:${m[2]}`;
}
