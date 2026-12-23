// 외부 사용량 조회: D1 행 수(Cloudflare REST)와 OpenAI 실제 비용(OpenAI Costs API).
// 둘 다 비밀값이 없으면(로컬, 또는 운영에 "0" 으로 등록) 꺼진 것으로 보고 부르지 않는다.
// 실패하면 throw — 감시는 "못 쟀다"를 따로 알린다. 오류 문구에 키를 넣지 않는다.

import type { AppEnv } from "../env.ts";

const TIMEOUT_MS = 10_000;
const BODY_PREVIEW_CHARS = 200;
/** 429 면 이만큼 기다렸다가 한 번만 다시 부른다. */
export const THROTTLE_RETRY_MS = 2_000;

/**
 * 상대가 요청 수 제한(429)으로 거절했고 다시 불러도 같았다. 키·권한 문제가 아니라 잠깐 막힌 것이라
 * 매시 감시는 알리지 않고 건너뛴다(하루 요약에는 실패로 드러난다).
 */
export class ThrottledError extends Error {}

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
export async function fetchOpenAiCost(c: UsageConfig, since: Date, until: Date, fetchFn: typeof fetch = fetch): Promise<number> {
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
		const body = (await getJson(`https://api.openai.com/v1/organization/costs?${qs}`, c.openaiAdminKey!, "OpenAI", fetchFn)) as CostsPage;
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

async function getJson(url: string, token: string, what: string, fetchFn: typeof fetch): Promise<unknown> {
	const call = () =>
		fetchFn(url, {
			headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
	let res = await call();
	if (res.status === 429) {
		await res.body?.cancel();
		await new Promise((r) => setTimeout(r, THROTTLE_RETRY_MS));
		res = await call();
		if (res.status === 429) throw new ThrottledError(`${what} 429`);
	}
	if (!res.ok) {
		const text = (await res.text().catch(() => "")).slice(0, BODY_PREVIEW_CHARS);
		throw new Error(`${what} ${res.status}${text ? `: ${text}` : ""}`);
	}
	return res.json();
}

function num(v: unknown): number {
	const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : 0;
	return Number.isFinite(n) ? n : 0;
}
