import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestD1, type TestD1 } from "./ai/d1-sqlite.test-helper.ts";
import type { AppEnv } from "./env.ts";
import { handleScheduled } from "./scheduled.ts";

// 2026-12-24 12:00 KST = 03:00 UTC (사전 생성 시간대 안)
const NOW = Date.UTC(2026, 11, 24, 3);
const TODAY = "2026-12-24";
const JUDGE_CRON = "5 19 * * *";
const PREGEN_CRON = "* 0-8 * * *";

let db: TestD1;
let fetchMock: ReturnType<typeof vi.fn>;

function env(): AppEnv {
	return {
		DB: db.d1,
		APP_ORIGIN: "https://x",
		AI_DAILY_CAP: "100",
		OPENAI_API_KEY: "test",
		JUDGE_CRON,
		PREGEN_CRON,
	} as unknown as AppEnv;
}

function controller(cron: string, scheduledTime = NOW): ScheduledController {
	return { cron, scheduledTime, noRetry() {} } as ScheduledController;
}

function addCandidate(id: string) {
	db.sql.prepare("INSERT INTO users (id, display_name, created_at) VALUES (?, ?, 0)").run(id, `이름${id}`);
	db.sql
		.prepare("INSERT INTO goals (user_id, text, start_date, end_date, created_at, updated_at) VALUES (?, ?, ?, ?, 0, 0)")
		.run(id, "매일 기타 연습", "2026-12-22", "2026-12-31");
	db.sql.prepare("INSERT INTO last_seen (user_id, judge_date) VALUES (?, ?)").run(id, TODAY);
}

function pregenStatus(id: string, date = TODAY) {
	return (
		db.sql.prepare("SELECT status FROM pregen_copies WHERE user_id = ? AND judge_date = ?").get(id, date) as
			| { status: string }
			| undefined
	)?.status;
}

beforeEach(() => {
	db = createTestD1();
	fetchMock = vi.fn(async () =>
		new Response(
			JSON.stringify({
				output: [
					{
						type: "message",
						content: [
							{
								type: "output_text",
								text: JSON.stringify({ praise: { text: "미리 칭찬", meme: null }, roast: { text: "미리 돌려까기", meme: null } }),
							},
						],
					},
				],
				moderation: { input: { flagged: false }, output: { flagged: false } },
			}),
		),
	);
	vi.stubGlobal("fetch", fetchMock);
	vi.spyOn(console, "log").mockImplementation(() => {});
	vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe("handleScheduled", () => {
	it("사전 생성 cron 이면 그날 문구를 만든다", async () => {
		addCandidate("u1");
		await handleScheduled(controller(PREGEN_CRON), env());
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(pregenStatus("u1")).toBe("done");
	});

	it("사전 생성은 예약 시각의 판정일로 처리한다(KST 04:00 전이면 전날)", async () => {
		addCandidate("u1");
		// 2026-12-24 03:59 KST = 12-23 18:59 UTC → 판정일 12-23
		await handleScheduled(controller(PREGEN_CRON, Date.UTC(2026, 11, 23, 18, 59)), env());
		expect(pregenStatus("u1", "2026-12-23")).toBe("done");
		expect(pregenStatus("u1")).toBeUndefined();
	});

	it("판정 cron 은 사전 생성을 하지 않는다", async () => {
		addCandidate("u1");
		await handleScheduled(controller(JUDGE_CRON), env());
		expect(fetchMock).not.toHaveBeenCalled();
		expect(pregenStatus("u1")).toBeUndefined();
	});

	it("모르는 cron 이면 아무것도 하지 않는다", async () => {
		addCandidate("u1");
		await handleScheduled(controller("0 0 * * *"), env());
		expect(fetchMock).not.toHaveBeenCalled();
	});
});
