import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestD1, type TestD1 } from "../ai/d1-sqlite.test-helper.ts";
import type { AppEnv } from "../env.ts";
import { handleScheduled } from "../scheduled.ts";
import type { EventGroup } from "./queries.ts";
import { runMonitor } from "./run.ts";

const WEBHOOK = "https://discord.test/api/webhooks/1/abc";
const MONITOR_CRON = "*/10 * * * *";

let db: TestD1;
let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;
let queries: { query: string; params: Record<string, string> }[];

function g(type: EventGroup["type"], a: string, b: string, c: string, n: number, cost = 0, ms = 0) {
	return { type, a, b, c, n, ms, cost };
}

/** 구간별로 다른 결과를 돌려주는 가짜 ANALYTICS 바인딩 */
function analytics(respond: (since: Date, until: Date) => ReturnType<typeof g>[]): AnalyticsSQLBinding {
	return {
		query: vi.fn(async (req: { query: string; params: Record<string, string> }) => {
			queries.push(req);
			const data = respond(new Date(req.params.since!), new Date(req.params.until!));
			return { data, rows: data.length, statistics: { elapsed_ms: 1, rows_read: 1, bytes_read: 1 } };
		}),
	} as unknown as AnalyticsSQLBinding;
}

function env(extra: Partial<Record<keyof AppEnv, unknown>> = {}): AppEnv {
	return {
		DB: db.d1,
		AI_DAILY_CAP: "10000",
		ALERT_WEBHOOK_URL: WEBHOOK,
		MONITOR_CRON,
		JUDGE_CRON: "5,20,35,50 19-20 * * *",
		PREGEN_CRON: "*/3 0-8 * * *",
		...extra,
	} as unknown as AppEnv;
}

function sentBodies() {
	return fetchMock.mock.calls
		.filter(([url]) => String(url).startsWith(WEBHOOK))
		.map(([, init]) => JSON.parse(String((init as RequestInit).body)));
}

beforeEach(() => {
	db = createTestD1();
	queries = [];
	fetchMock = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));
});

describe("runMonitor", () => {
	// 12/24 14:00 KST = 05:00 UTC (18시 전)
	const NOW = new Date(Date.UTC(2026, 11, 24, 5, 0));

	it("최근 30분·오늘 한도 구간을 ISO 시각으로 조회한다", async () => {
		await runMonitor(env({ ANALYTICS: analytics(() => []) }), NOW, fetchMock);
		expect(queries).toHaveLength(2);
		expect(queries[0]!.params).toEqual({ since: "2026-12-24T04:30:00.000Z", until: "2026-12-24T05:00:00.000Z" });
		expect(queries[1]!.params).toEqual({ since: "2026-12-24T00:00:00.000Z", until: "2026-12-24T05:00:00.000Z" });
		expect(queries[0]!.query).toContain("events.analyticsEngine.neutsaeng_events");
		expect(queries[0]!.query).not.toContain("_sample_interval");
	});

	it("체크 저장 5xx 가 3건이면 디스코드로 알린다", async () => {
		const a = analytics(() => [g("req", "/api/check", "POST", "5xx", 3), g("req", "/api/check", "POST", "2xx", 100)]);
		const checks = await runMonitor(env({ ANALYTICS: a }), NOW, fetchMock);
		expect(checks.find((c) => c.key === "check_5xx")?.firing).toBe(true);
		expect(sentBodies()[0].embeds.map((e: { title: string }) => e.title)).toContain("🚨 울림 · 3 체크 저장 실패");
	});

	it("18시 뒤에는 09~18시 구간을 한 번 더 조회해 한도 신호를 본다", async () => {
		const after18 = new Date(Date.UTC(2026, 11, 24, 10, 0)); // 19:00 KST
		const a = analytics((since, until) =>
			until.getTime() === Date.UTC(2026, 11, 24, 9) ? [g("req", "/api/me", "GET", "2xx", 25_000)] : [],
		);
		const checks = await runMonitor(env({ ANALYTICS: a }), after18, fetchMock);
		expect(queries).toHaveLength(3);
		expect(checks.find((c) => c.key === "worker_quota")?.firing).toBe(true);
	});

	it("지표를 못 읽으면 그 사실을 알리고, AI 상한은 D1 로 계속 판단한다", async () => {
		db.sql.prepare("INSERT INTO ai_usage (judge_date, calls) VALUES ('2026-12-24', 9000)").run();
		const broken = { query: async () => Promise.reject(new Error("422 unsupported")) } as unknown as AnalyticsSQLBinding;
		const checks = await runMonitor(env({ ANALYTICS: broken }), NOW, fetchMock);
		expect(checks.map((c) => [c.key, c.firing])).toEqual([
			["monitor_query", true],
			["ai_cap", true],
		]);
		const titles = sentBodies()[0].embeds.map((e: { title: string }) => e.title);
		expect(titles).toEqual(["🚨 울림 · 감시 지표 조회 실패", "🚨 울림 · 6 AI 하루 상한 근접"]);
	});

	describe("외부 사용량(알림 8·9)", () => {
		const KEYS = { CF_ANALYTICS_TOKEN: "t", CF_ACCOUNT_ID: "acc", D1_DATABASE_NAME: "neutsaeng-db", OPENAI_ADMIN_KEY: "k", OPENAI_PROJECT_ID: "" };
		const apiCalls = () => fetchMock.mock.calls.map(([u]) => String(u)).filter((u) => !u.startsWith("https://discord.test"));

		function routeFetch(d1: unknown, openai: unknown, status = 200) {
			fetchMock = vi.fn<typeof fetch>(async (input) => {
				const url = String(input);
				if (url.includes("/d1/insights/")) return new Response(JSON.stringify(d1), { status });
				if (url.includes("api.openai.com")) return new Response(JSON.stringify(openai), { status });
				return new Response(null, { status: 204 });
			});
		}

		it("키가 없으면 부르지 않는다", async () => {
			await runMonitor(env({ ANALYTICS: analytics(() => []), CF_ANALYTICS_TOKEN: "0", OPENAI_ADMIN_KEY: "0" }), NOW, fetchMock);
			expect(apiCalls()).toEqual([]);
		});

		it("매시 첫 실행에서 D1·OpenAI 를 조회해 한도에 가까우면 알린다", async () => {
			routeFetch(
				{ success: true, result: [{ rows_read: 10, rows_written: 85_000 }] },
				{ data: [{ results: [{ amount: { value: 45, currency: "usd" }, project_id: "proj_a" }] }], has_more: false },
			);
			const checks = await runMonitor(env({ ANALYTICS: analytics(() => []), ...KEYS }), NOW, fetchMock);
			expect(checks.find((c) => c.key === "d1_quota")?.firing).toBe(true);
			expect(checks.find((c) => c.key === "openai_budget")?.firing).toBe(true);
			expect(checks.find((c) => c.key === "usage_query")?.firing).toBe(false);
			// 18시 전: 오늘 구간 한 번만
			expect(apiCalls().filter((u) => u.includes("/d1/"))).toHaveLength(1);
			// D1 자동 조회가 켜지면 알림 7 의 대시보드 안내는 빠진다
			expect(checks.find((c) => c.key === "worker_quota")?.detail.join("\n")).not.toContain("대시보드");
		});

		it("매시 첫 실행이 아니면 부르지 않는다", async () => {
			routeFetch({ success: true, result: [] }, { data: [], has_more: false });
			await runMonitor(env({ ANALYTICS: analytics(() => []), ...KEYS }), new Date(Date.UTC(2026, 11, 24, 5, 20)), fetchMock);
			expect(apiCalls()).toEqual([]);
		});

		it("조회가 실패하면 사용량 조회 실패를 알린다", async () => {
			routeFetch({ success: false }, { error: {} }, 401);
			const checks = await runMonitor(env({ ANALYTICS: analytics(() => []), ...KEYS }), NOW, fetchMock);
			const failed = checks.find((c) => c.key === "usage_query");
			expect(failed?.firing).toBe(true);
			expect(failed?.detail.join("\n")).toMatch(/D1: .*401[\s\S]*OpenAI: .*401/);
			expect(sentBodies()[0].embeds.map((e: { title: string }) => e.title)).toContain("🚨 울림 · 사용량 조회 실패");
		});

		it("OpenAI 가 다시 불러도 429 면 조회 실패로 알리지 않는다(D1 은 판단)", async () => {
			vi.useFakeTimers({ toFake: ["setTimeout"] });
			try {
				fetchMock = vi.fn<typeof fetch>(async (input) => {
					const url = String(input);
					if (url.includes("/d1/insights/")) return new Response(JSON.stringify({ success: true, result: [] }));
					if (url.includes("api.openai.com")) return new Response(JSON.stringify({ error: {} }), { status: 429 });
					return new Response(null, { status: 204 });
				});
				const run = runMonitor(env({ ANALYTICS: analytics(() => []), ...KEYS }), NOW, fetchMock);
				await vi.runAllTimersAsync();
				const checks = await run;
				expect(apiCalls().filter((u) => u.includes("api.openai.com"))).toHaveLength(3);
				expect(checks.find((c) => c.key === "usage_query")?.firing).toBe(false);
				expect(checks.find((c) => c.key === "openai_budget")).toBeUndefined();
				expect(checks.find((c) => c.key === "d1_quota")?.firing).toBe(false);
			} finally {
				vi.useRealTimers();
			}
		});
	});

	it("바인딩이 없어도(로컬) 던지지 않는다", async () => {
		const checks = await runMonitor(env({ ALERT_WEBHOOK_URL: undefined }), NOW, fetchMock);
		expect(checks.find((c) => c.key === "monitor_query")?.firing).toBe(true);
		expect(fetchMock).not.toHaveBeenCalled();
	});
});

describe("하루 요약(한국 09:10)", () => {
	const SUMMARY_AT = new Date(Date.UTC(2026, 11, 25, 0, 10)); // 12/25 09:10 KST

	function seed() {
		for (const [id, ok] of [
			["a", 1],
			["b", 0],
		] as const) {
			db.sql.prepare("INSERT INTO users (id, display_name, created_at) VALUES (?, ?, 0)").run(id, id);
			db.sql
				.prepare("INSERT INTO goals (user_id, text, start_date, end_date, created_at, updated_at) VALUES (?, '목표', '2026-12-22', '2026-12-31', ?, 0)")
				.run(id, Date.UTC(2026, 11, 24, 3));
			db.sql.prepare("INSERT INTO judgments (user_id, judge_date, success) VALUES (?, '2026-12-24', ?)").run(id, ok);
		}
		db.sql.prepare("INSERT INTO checks (user_id, judge_date, checked_at) VALUES ('a', '2026-12-24', 0)").run();
		db.sql.prepare("INSERT INTO ai_usage (judge_date, calls) VALUES ('2026-12-24', 3)").run();
	}

	it("어제 숫자·AI 비용·재예측을 보낸다", async () => {
		seed();
		const a = analytics(() => [
			g("req", "/api/check", "POST", "2xx", 40),
			g("ai", "pregen", "ok", "m", 2, 0.001, 4000),
			g("ai", "realtime", "timeout", "m", 1, 0.0002, 5000),
			g("share", "view", "", "", 4),
		]);
		await runMonitor(env({ ANALYTICS: a }), SUMMARY_AT, fetchMock);
		const summary = sentBodies().find((b) => b.embeds[0].title.startsWith("📋"));
		expect(summary.embeds[0].title).toBe("📋 하루 요약 · 2026-12-24");
		const text = summary.embeds[0].fields.map((f: { name: string; value: string }) => `${f.name}\n${f.value}`).join("\n");
		expect(text).toContain("하루 참여자 2명 · 성공 1명 · 체크 1건");
		expect(text).toContain("누적 등록 2명 (어제 신규 2명)");
		expect(text).toContain("호출 3회 (판정일 집계 3회)");
		expect(text).toContain("실시간 평균 5000ms");
		expect(text).toContain("view 4");
		expect(text).toContain("시나리오 A");
		expect(text).toContain("D1 읽기·쓰기 사용률은 대시보드에서 확인 (자동 조회 꺼짐)");
	});

	it("키가 있으면 어제 D1 사용량과 이번 달 OpenAI 비용을 싣는다", async () => {
		seed();
		fetchMock = vi.fn<typeof fetch>(async (input) => {
			const url = new URL(String(input));
			if (url.pathname.includes("/d1/insights/")) {
				// 어제 한도 하루(12/24 00:00 ~ 12/25 00:00 UTC)
				expect(url.searchParams.get("since")).toBe("2026-12-24T00:00:00.000Z");
				expect(url.searchParams.get("until")).toBe("2026-12-25T00:00:00.000Z");
				return new Response(JSON.stringify({ success: true, result: [{ rows_read: 1_000_000, rows_written: 5_000 }] }));
			}
			if (url.hostname === "api.openai.com") {
				return new Response(JSON.stringify({ data: [{ results: [{ amount: { value: 12.3, currency: "usd" }, project_id: "p" }] }], has_more: false }));
			}
			return new Response(null, { status: 204 });
		});
		const keys = { CF_ANALYTICS_TOKEN: "t", CF_ACCOUNT_ID: "acc", D1_DATABASE_NAME: "neutsaeng-db", OPENAI_ADMIN_KEY: "k" };
		await runMonitor(env({ ANALYTICS: analytics(() => []), ...keys }), SUMMARY_AT, fetchMock);
		const summary = sentBodies().find((b) => b.embeds[0]?.title?.startsWith("📋"));
		const text = summary.embeds[0].fields.map((f: { value: string }) => f.value).join("\n");
		expect(text).toContain("D1 읽기 1,000,000행 · 쓰기 5,000행 = 한도의 20.0%");
		expect(text).toContain("OpenAI 이번 달 실제 비용 $12.30 / 예산 $50");
	});

	it("다른 시각에는 요약을 보내지 않는다", async () => {
		await runMonitor(env({ ANALYTICS: analytics(() => []) }), new Date(Date.UTC(2026, 11, 25, 0, 20)), fetchMock);
		expect(sentBodies().some((b) => b.embeds[0]?.title.startsWith("📋"))).toBe(false);
	});

	it("요약을 못 보내면 실패로 던져 cron 실패 알림으로 넘긴다", async () => {
		fetchMock = vi.fn<typeof fetch>(async () => new Response(null, { status: 500 }));
		await expect(runMonitor(env({ ANALYTICS: analytics(() => []) }), SUMMARY_AT, fetchMock)).rejects.toThrow(/하루 요약/);
	});
});

it("감시 cron 표현식이면 감시를 돈다", async () => {
	const query = vi.fn(async () => ({ data: [], rows: 0, statistics: { elapsed_ms: 0, rows_read: 0, bytes_read: 0 } }));
	await handleScheduled(
		{ cron: MONITOR_CRON, scheduledTime: Date.UTC(2026, 11, 24, 5), noRetry() {} } as ScheduledController,
		env({ ANALYTICS: { query }, ALERT_WEBHOOK_URL: undefined }),
	);
	expect(query).toHaveBeenCalled();
});
