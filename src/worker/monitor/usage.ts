// 외부 사용량 조회: D1 행 수(Cloudflare REST)와 OpenAI 실제 비용(OpenAI Costs API).
// 둘 다 비밀값이 없으면(로컬, 또는 운영에 "0" 으로 등록) 꺼진 것으로 보고 부르지 않는다.
// 실패하면 throw — 감시는 "못 쟀다"를 따로 알린다. 오류 문구에 키를 넣지 않는다.

import type { AppEnv } from "../env.ts";

const TIMEOUT_MS = 10_000;
const BODY_PREVIEW_CHARS = 200;

/**
 * OpenAI 관리 API 는 분당 10회 제한을 나가는 IP 단위로 세는 것으로 보인다. Worker 는 그 IP 를 다른 Worker 와
 * 나눠 써서, 우리가 시간당 1번만 불러도 429 가 난다(2026-12-23 실험: 같은 키가 몇 초 사이에 429·200 을 오감).
 * 잠깐 뒤 다시 부르면 대개 통과한다.
 */
const RATE_LIMIT_RETRY_DELAYS_MS = [3_000, 10_000];
const MAX_RETRY_AFTER_MS = 20_000;

/** 다시 불러도 429 — 키·권한 문제가 아니라 공용 IP 가 막힌 것이다. */
export class RateLimitedError extends Error {
	override name = "RateLimitedError";
}

type Sleep = (ms: number) => Promise<unknown>;
const sleepMs: Sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export interface UsageConfig {
	/** Cloudflare API 토큰(Account → D1 → Read). 없으면 D1 조회 꺼짐 */
	cfToken?: string;
	cfAccountId?: string;
	d1Name?: string;
	/** OpenAI Admin 키. 없으면 OpenAI 비용 조회 꺼짐 */
	openaiAdminKey?: string;
	/** 이 프로젝트 비용만 더한다. 없으면 조직 전체 */
	openaiProjectId?: string;
}

/** 비어 있거나 "0" 이면 등록 안 한 것으로 본다(secret 은 선언하면 운영에 등록해야 배포되므로 "0" 으로 끈다). */
export function setValue(v: string | undefined): string | undefined {
	const t = v?.trim();
	return t && t !== "0" ? t : undefined;
}

export function usageConfigOf(env: AppEnv): UsageConfig {
	return {
		cfToken: setValue(env.CF_ANALYTICS_TOKEN),
		cfAccountId: setValue(env.CF_ACCOUNT_ID),
		d1Name: setValue(env.D1_DATABASE_NAME),
		openaiAdminKey: setValue(env.OPENAI_ADMIN_KEY),
		openaiProjectId: setValue(env.OPENAI_PROJECT_ID),
	};
}

export const d1Enabled = (c: UsageConfig) => Boolean(c.cfToken && c.cfAccountId && c.d1Name);
export const openaiEnabled = (c: UsageConfig) => Boolean(c.openaiAdminKey);

export interface D1Usage {
	rowsRead: number;
	rowsWritten: number;
}

/**
 * [since, until) 동안 이 DB 의 읽기·쓰기 행 수. D1 청구와 같은 데이터다(몇 분 늦게 반영).
 * GET /accounts/{id}/d1/insights/databases — `npx cf d1 insights databases` 와 같은 API.
 */
export async function fetchD1Usage(c: UsageConfig, since: Date, until: Date, fetchFn: typeof fetch = fetch): Promise<D1Usage> {
	if (!d1Enabled(c)) throw new Error("D1 조회 설정 없음");
	const qs = new URLSearchParams({
		database_name: c.d1Name!,
		exact: "true",
		since: since.toISOString(),
		until: until.toISOString(),
		limit: "5",
	});
	const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(c.cfAccountId!)}/d1/insights/databases?${qs}`;
	const body = await getJson(url, c.cfToken!, "Cloudflare D1", fetchFn);
	const env = body as { success?: boolean; errors?: { message?: string }[]; result?: { rows_read?: unknown; rows_written?: unknown }[] };
	if (env.success === false || !Array.isArray(env.result)) {
		throw new Error(`Cloudflare D1 응답 이상: ${env.errors?.map((e) => e.message).join(", ") || "result 없음"}`);
	}
	// 사용이 없으면 목록에 안 나온다 → 0
	return env.result.reduce<D1Usage>(
		(s, r) => ({ rowsRead: s.rowsRead + num(r.rows_read), rowsWritten: s.rowsWritten + num(r.rows_written) }),
		{ rowsRead: 0, rowsWritten: 0 },
	);
}

const MAX_COST_PAGES = 5;

/**
 * [since, until) 동안 OpenAI 실제 비용(USD). 하루 단위 묶음이라 since 는 하루 경계로 준다.
 * GET /v1/organization/costs (Admin 키). 프로젝트별로 묶어 받아 설정한 프로젝트만 더한다.
 */
export async function fetchOpenAiCost(
	c: UsageConfig,
	since: Date,
	until: Date,
	fetchFn: typeof fetch = fetch,
	sleep: Sleep = sleepMs,
): Promise<number> {
	if (!openaiEnabled(c)) throw new Error("OpenAI 조회 설정 없음");
	let total = 0;
	let page: string | undefined;
	for (let i = 0; i < MAX_COST_PAGES; i++) {
		const qs = new URLSearchParams({
			start_time: String(Math.floor(since.getTime() / 1000)),
			end_time: String(Math.ceil(until.getTime() / 1000)),
			bucket_width: "1d",
			limit: "31",
			group_by: "project_id",
		});
		if (page) qs.set("page", page);
		const body = (await getJson(`https://api.openai.com/v1/organization/costs?${qs}`, c.openaiAdminKey!, "OpenAI", fetchFn, {
			delaysMs: RATE_LIMIT_RETRY_DELAYS_MS,
			sleep,
		})) as CostsPage;
		if (!Array.isArray(body.data)) throw new Error("OpenAI 응답 이상: data 없음");
		for (const bucket of body.data) {
			for (const r of bucket.results ?? []) {
				if (c.openaiProjectId && r.project_id !== c.openaiProjectId) continue;
				if (r.amount && String(r.amount.currency).toLowerCase() === "usd") total += num(r.amount.value);
			}
		}
		if (!body.has_more || !body.next_page) return total;
		page = body.next_page;
	}
	throw new Error(`OpenAI 비용 페이지가 ${MAX_COST_PAGES}쪽을 넘음`);
}

interface CostsPage {
	data?: { results?: { amount?: { value?: unknown; currency?: unknown }; project_id?: string | null }[] }[];
	has_more?: boolean;
	next_page?: string | null;
}

/** 429 를 받으면 delaysMs 만큼(Retry-After 가 있으면 그 값) 쉬고 다시 부른다. 끝까지 429 면 RateLimitedError. */
interface RetryOn429 {
	delaysMs: readonly number[];
	sleep: Sleep;
}

async function getJson(url: string, token: string, what: string, fetchFn: typeof fetch, retry?: RetryOn429): Promise<unknown> {
	for (let attempt = 0; ; attempt++) {
		const res = await fetchFn(url, {
			headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		if (res.ok) return res.json();
		logHttpError(what, res);
		const text = (await res.text().catch(() => "")).slice(0, BODY_PREVIEW_CHARS);
		const message = `${what} ${res.status}${text ? `: ${text}` : ""}`;
		if (res.status !== 429 || !retry) throw new Error(message);
		const delay = retry.delaysMs[attempt];
		if (delay === undefined) throw new RateLimitedError(`${message} (${attempt + 1}번 시도)`);
		await retry.sleep(retryAfterMs(res.headers) ?? delay);
	}
}

function retryAfterMs(headers: Headers): number | undefined {
	const sec = Number(headers.get("retry-after"));
	return Number.isFinite(sec) && sec > 0 ? Math.min(sec * 1000, MAX_RETRY_AFTER_MS) : undefined;
}

/**
 * 실패 응답의 헤더 중 어디서 막혔는지 가르는 것만 남긴다(값에 키·토큰 없음).
 * 예: OpenAI API 서버가 답했으면 x-request-id·openai-processing-ms 가 있고, 그 앞단에서 막혔으면 없다.
 */
const DIAG_HEADERS = ["x-request-id", "openai-processing-ms", "openai-organization", "retry-after", "server", "cf-ray", "content-type", "cf-mitigated"];

export function diagHeaders(headers: Headers): Record<string, string> {
	const out: Record<string, string> = {};
	for (const name of DIAG_HEADERS) {
		const v = headers.get(name);
		// 조직 ID 는 있는지만 본다
		if (v !== null) out[name] = name === "openai-organization" ? "(있음)" : v.slice(0, 80);
	}
	for (const [name, v] of headers) if (/ratelimit/i.test(name)) out[name] = v.slice(0, 80);
	return out;
}

function logHttpError(what: string, res: Response): void {
	console.error(JSON.stringify({ event: "monitor.usage_http_error", what, status: res.status, headers: diagHeaders(res.headers) }));
}

function num(v: unknown): number {
	const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : 0;
	return Number.isFinite(n) ? n : 0;
}
