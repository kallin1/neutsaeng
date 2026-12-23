import { describe, expect, it, vi } from "vitest";
import { d1Quota, openAiBudget, usageQuery } from "./evaluate.ts";
import { d1Enabled, fetchD1Usage, fetchOpenAiCost, openaiEnabled, setValue, THROTTLE_RETRY_MS, ThrottledError, type UsageConfig } from "./usage.ts";

const CF: UsageConfig = { cfToken: "cf-token", cfAccountId: "acc", d1Name: "neutsaeng-db" };
const OAI: UsageConfig = { openaiAdminKey: "sk-admin-secret", openaiProjectId: "proj_a" };

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("setValue", () => {
	it("비어 있거나 0 이면 꺼진 것으로 본다", () => {
		expect(setValue(undefined)).toBeUndefined();
		expect(setValue("")).toBeUndefined();
		expect(setValue(" 0 ")).toBeUndefined();
		expect(setValue("abc")).toBe("abc");
		expect(d1Enabled({ ...CF, cfToken: undefined })).toBe(false);
		expect(openaiEnabled({})).toBe(false);
	});
});

describe("fetchD1Usage", () => {
	it("구간·DB 이름을 넣어 부르고 행 수를 더한다", async () => {
		const fetchFn = vi.fn<typeof fetch>(async () =>
			json({ success: true, errors: [], result: [{ database_name: "neutsaeng-db", rows_read: 1778, rows_written: 13, queries: 409 }] }),
		);
		const u = await fetchD1Usage(CF, new Date("2026-12-22T00:00:00Z"), new Date("2026-12-22T02:00:00Z"), fetchFn);
		expect(u).toEqual({ rowsRead: 1778, rowsWritten: 13 });
		const [url, init] = fetchFn.mock.calls[0]!;
		const parsed = new URL(String(url));
		expect(parsed.pathname).toBe("/client/v4/accounts/acc/d1/insights/databases");
		expect(parsed.searchParams.get("database_name")).toBe("neutsaeng-db");
		expect(parsed.searchParams.get("exact")).toBe("true");
		expect(parsed.searchParams.get("since")).toBe("2026-12-22T00:00:00.000Z");
		expect(parsed.searchParams.get("until")).toBe("2026-12-22T02:00:00.000Z");
		expect((init!.headers as Record<string, string>).Authorization).toBe("Bearer cf-token");
	});

	it("사용이 없어 목록이 비면 0", async () => {
		const fetchFn = vi.fn<typeof fetch>(async () => json({ success: true, result: [] }));
		expect(await fetchD1Usage(CF, new Date(0), new Date(1), fetchFn)).toEqual({ rowsRead: 0, rowsWritten: 0 });
	});

	it("권한 오류면 상태 코드로 던진다(토큰은 문구에 없음)", async () => {
		const fetchFn = vi.fn<typeof fetch>(async () => json({ success: false, errors: [{ message: "Authentication error" }] }, 403));
		const err = await fetchD1Usage(CF, new Date(0), new Date(1), fetchFn).catch((e: Error) => e);
		expect(String(err)).toContain("Cloudflare D1 403");
		expect(String(err)).not.toContain("cf-token");
	});
});

describe("fetchOpenAiCost", () => {
	const bucket = (results: unknown[]) => ({ object: "bucket", start_time: 0, end_time: 1, results });
	const cost = (value: number, project_id: string | null) => ({
		object: "organization.costs.result",
		amount: { value, currency: "usd" },
		line_item: null,
		project_id,
	});

	it("설정한 프로젝트 비용만 더하고 다음 쪽도 읽는다", async () => {
		const fetchFn = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(json({ object: "page", data: [bucket([cost(1.5, "proj_a"), cost(9, "proj_b")])], has_more: true, next_page: "p2" }))
			.mockResolvedValueOnce(json({ object: "page", data: [bucket([cost(0.25, "proj_a")]), bucket([])], has_more: false, next_page: null }));
		const total = await fetchOpenAiCost(OAI, new Date("2026-12-01T00:00:00Z"), new Date("2026-12-22T00:00:00Z"), fetchFn);
		expect(total).toBeCloseTo(1.75);
		const first = new URL(String(fetchFn.mock.calls[0]![0]));
		expect(first.pathname).toBe("/v1/organization/costs");
		expect(first.searchParams.get("start_time")).toBe(String(Date.UTC(2026, 11, 1) / 1000));
		expect(first.searchParams.get("bucket_width")).toBe("1d");
		expect(first.searchParams.get("group_by")).toBe("project_id");
		expect(new URL(String(fetchFn.mock.calls[1]![0])).searchParams.get("page")).toBe("p2");
	});

	it("프로젝트를 정하지 않으면 조직 전체를 더한다", async () => {
		const fetchFn = vi.fn<typeof fetch>(async () => json({ data: [bucket([cost(1, "proj_a"), cost(2, null)])], has_more: false }));
		expect(await fetchOpenAiCost({ openaiAdminKey: "k" }, new Date(0), new Date(1), fetchFn)).toBe(3);
	});

	it("오류 응답이면 던지고 키는 문구에 없다", async () => {
		const fetchFn = vi.fn<typeof fetch>(async () => json({ error: { message: "Invalid API key" } }, 401));
		const err = await fetchOpenAiCost(OAI, new Date(0), new Date(1), fetchFn).catch((e: Error) => e);
		expect(String(err)).toContain("OpenAI 401");
		expect(String(err)).not.toContain("sk-admin-secret");
	});

	describe("429", () => {
		const ok = () => json({ data: [bucket([cost(2, "proj_a")])], has_more: false });
		const throttled = () => json({ error: { message: "rate limit" } }, 429);

		it("잠깐 기다렸다 한 번 다시 부르고, 되면 그 값", async () => {
			vi.useFakeTimers();
			try {
				const fetchFn = vi.fn<typeof fetch>().mockResolvedValueOnce(throttled()).mockResolvedValueOnce(ok());
				const pending = fetchOpenAiCost(OAI, new Date(0), new Date(1), fetchFn);
				await vi.advanceTimersByTimeAsync(THROTTLE_RETRY_MS);
				expect(await pending).toBe(2);
				expect(fetchFn).toHaveBeenCalledTimes(2);
			} finally {
				vi.useRealTimers();
			}
		});

		it("다시 불러도 429 면 ThrottledError(키는 문구에 없음)", async () => {
			vi.useFakeTimers();
			try {
				const fetchFn = vi.fn<typeof fetch>(async () => throttled());
				const pending = fetchOpenAiCost(OAI, new Date(0), new Date(1), fetchFn).catch((e: unknown) => e);
				await vi.advanceTimersByTimeAsync(THROTTLE_RETRY_MS);
				const err = await pending;
				expect(err).toBeInstanceOf(ThrottledError);
				expect(String(err)).toContain("OpenAI 429");
				expect(String(err)).not.toContain("sk-admin-secret");
				expect(fetchFn).toHaveBeenCalledTimes(2);
			} finally {
				vi.useRealTimers();
			}
		});
	});
});

describe("알림 8·9 판단", () => {
	const z = { rowsRead: 0, rowsWritten: 0 };

	it("D1: 읽기·쓰기 중 높은 쪽으로 80% 를 본다", () => {
		expect(d1Quota({ usedNow: { rowsRead: 3_999_999, rowsWritten: 0 }, usedBy18: null }).firing).toBe(false);
		expect(d1Quota({ usedNow: { rowsRead: 4_000_000, rowsWritten: 0 }, usedBy18: null }).firing).toBe(true);
		expect(d1Quota({ usedNow: { rowsRead: 0, rowsWritten: 80_000 }, usedBy18: null }).firing).toBe(true);
	});

	it("D1: 18시까지 20% 면 미리 알린다", () => {
		expect(d1Quota({ usedNow: { rowsRead: 0, rowsWritten: 30_000 }, usedBy18: { rowsRead: 0, rowsWritten: 19_999 } }).firing).toBe(false);
		expect(d1Quota({ usedNow: z, usedBy18: { rowsRead: 1_000_000, rowsWritten: 0 } }).firing).toBe(true);
	});

	it("OpenAI: 예산 $50 의 80% 부터", () => {
		expect(openAiBudget(39.99, true).firing).toBe(false);
		expect(openAiBudget(40, true).firing).toBe(true);
		expect(openAiBudget(1, false).detail.join("\n")).toContain("조직 전체");
	});

	it("조회 실패가 있으면 울린다", () => {
		expect(usageQuery([]).firing).toBe(false);
		expect(usageQuery(["D1: 403"]).firing).toBe(true);
	});
});
