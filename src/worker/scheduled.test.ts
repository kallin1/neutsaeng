import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestD1, type TestD1 } from "./ai/d1-sqlite.test-helper.ts";
import { clearAlertMemory, errorSignature } from "./alert.ts";
import { SEASON_LAST_DAY } from "../shared/day.ts";
import type { AppEnv } from "./env.ts";
import { judgeDay } from "./judge.ts";
import { handleScheduled } from "./scheduled.ts";

// 2026-12-24 12:00 KST = 03:00 UTC (사전 생성 시간대 안)
const NOW = Date.UTC(2026, 11, 24, 3);
const TODAY = "2026-12-24";
const JUDGE_CRON = "5,20,35,50 19-20 * * *";
const PREGEN_CRON = "*/3 0-8 * * *";

let db: TestD1;
let fetchMock: ReturnType<typeof vi.fn>;

function env(extra: Record<string, string> = {}): AppEnv {
	return {
		DB: db.d1,
		APP_ORIGIN: "https://x",
		AI_DAILY_CAP: "100",
		OPENAI_API_KEY: "test",
		JUDGE_CRON,
		PREGEN_CRON,
		...extra,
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
	vi.spyOn(console, "error").mockImplementation(() => {});
	clearAlertMemory();
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

// 말투는 무작위로 고르므로 테스트에서는 주접(hype)으로 고정한다
beforeEach(() => {
	vi.spyOn(Math, "random").mockReturnValue(0.99);
});
afterEach(() => {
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

// ── 판정 확정 ───────────────────────────────────────────

// 2026-12-25 04:05 KST = 12-24 19:05 UTC → 12-24 를 확정한다.
const JUDGE_AT = Date.UTC(2026, 11, 24, 19, 5);
const JUDGED = "2026-12-24";

function addGoalUser(id: string, startDate: string, endDate = "2026-12-31") {
	db.sql.prepare("INSERT INTO users (id, display_name, created_at) VALUES (?, ?, 0)").run(id, `이름${id}`);
	db.sql
		.prepare("INSERT INTO goals (user_id, text, start_date, end_date, created_at, updated_at) VALUES (?, ?, ?, ?, 0, 0)")
		.run(id, "매일 기타 연습", startDate, endDate);
}

function addCheck(id: string, judgeDate: string) {
	db.sql.prepare("INSERT INTO checks (user_id, judge_date, checked_at) VALUES (?, ?, 0)").run(id, judgeDate);
}

function judgmentsOf(date = JUDGED) {
	return db.sql
		.prepare("SELECT user_id, success FROM judgments WHERE judge_date = ? ORDER BY user_id")
		.all(date)
		.map((r) => ({ ...r }));
}

describe("판정 확정 cron", () => {
	it("어제 체크한 사람은 성공, 안 한 사람은 실패로 기록한다", async () => {
		addGoalUser("a", "2026-12-22");
		addGoalUser("b", "2026-12-22");
		addCheck("a", JUDGED);
		addCheck("b", "2026-12-23"); // 다른 날 체크는 어제 몫이 아니다
		await handleScheduled(controller(JUDGE_CRON, JUDGE_AT), env());
		expect(judgmentsOf()).toEqual([
			{ user_id: "a", success: 1 },
			{ user_id: "b", success: 0 },
		]);
	});

	it("참여 기간 밖인 사람은 기록하지 않는다", async () => {
		addGoalUser("today", "2026-12-25"); // 오늘 등록 — 어제는 참여 전
		addGoalUser("ended", "2026-12-20", "2026-12-23");
		addGoalUser("first", JUDGED); // 어제가 첫날이면 대상
		await handleScheduled(controller(JUDGE_CRON, JUDGE_AT), env());
		expect(judgmentsOf()).toEqual([{ user_id: "first", success: 0 }]);
	});

	it("목표가 없는 사용자는 기록하지 않는다", async () => {
		db.sql.prepare("INSERT INTO users (id, display_name, created_at) VALUES ('x', 'x', 0)").run();
		await handleScheduled(controller(JUDGE_CRON, JUDGE_AT), env());
		expect(judgmentsOf()).toEqual([]);
	});

	it("두 번 돌아도 결과가 같고, 확정 뒤 들어온 체크로 바뀌지 않는다", async () => {
		addGoalUser("a", "2026-12-22");
		await handleScheduled(controller(JUDGE_CRON, JUDGE_AT), env());
		addCheck("a", JUDGED); // 소급 체크가 생겨도
		await handleScheduled(controller(JUDGE_CRON, JUDGE_AT), env());
		expect(judgmentsOf()).toEqual([{ user_id: "a", success: 0 }]);
		expect(db.sql.prepare("SELECT COUNT(*) AS n FROM judgments").get()).toEqual({ n: 1 });
	});

	it("새벽 4시 경계: 04:00 부터는 전날을, 03:59:59 에는 그 전날을 확정한다", async () => {
		addGoalUser("a", "2026-12-22");
		addCheck("a", "2026-12-23");
		// 12-25 03:59:59 KST = 12-24 18:59:59 UTC → 판정일 12-24 진행 중, 확정 대상은 12-23
		await handleScheduled(controller(JUDGE_CRON, Date.UTC(2026, 11, 24, 18, 59, 59)), env());
		expect(judgmentsOf("2026-12-23")).toEqual([{ user_id: "a", success: 1 }]);
		expect(judgmentsOf()).toEqual([]);
		// 12-25 04:00:00 KST = 12-24 19:00 UTC → 확정 대상 12-24
		await handleScheduled(controller(JUDGE_CRON, Date.UTC(2026, 11, 24, 19, 0, 0)), env());
		expect(judgmentsOf()).toEqual([{ user_id: "a", success: 0 }]);
	});

	it("12/31 다음 날(1/1)은 판정하지 않는다", async () => {
		addGoalUser("a", "2026-12-22", "2027-01-05");
		// 2027-01-02 04:05 KST → 확정 대상 2027-01-01
		await handleScheduled(controller(JUDGE_CRON, Date.UTC(2027, 0, 1, 19, 5)), env());
		expect(judgmentsOf("2027-01-01")).toEqual([]);
	});
});

describe("시즌 결과 집계(12/31 확정 때)", () => {
	// 2027-01-01 04:05 KST = 2026-12-31 19:05 UTC → 12-31 확정
	const LAST_JUDGE_AT = Date.UTC(2026, 11, 31, 19, 5);

	function resultsOf() {
		return db.sql
			.prepare("SELECT user_id, success_days, joined_days, computed_at FROM results ORDER BY user_id")
			.all()
			.map((r) => ({ ...r }));
	}

	function addJudgment(id: string, date: string, success: 0 | 1) {
		db.sql.prepare("INSERT INTO judgments (user_id, judge_date, success) VALUES (?, ?, ?)").run(id, date, success);
	}

	it("12/31 판정과 함께 사람별 참여 일수·성공 일수를 저장한다", async () => {
		addGoalUser("a", "2026-12-29"); // 29, 30, 31 → 3일
		addJudgment("a", "2026-12-29", 1);
		addJudgment("a", "2026-12-30", 0);
		addCheck("a", "2026-12-31");
		addGoalUser("b", "2026-12-31"); // 마지막 날 등록 → 1일, 체크 안 함
		await handleScheduled(controller(JUDGE_CRON, LAST_JUDGE_AT), env());
		expect(judgmentsOf("2026-12-31")).toEqual([
			{ user_id: "a", success: 1 },
			{ user_id: "b", success: 0 },
		]);
		expect(resultsOf()).toEqual([
			{ user_id: "a", success_days: 2, joined_days: 3, computed_at: LAST_JUDGE_AT },
			{ user_id: "b", success_days: 0, joined_days: 1, computed_at: LAST_JUDGE_AT },
		]);
	});

	it("판정이 빠진 날도 참여 일수에 들어간다(분모는 목표 기간)", async () => {
		addGoalUser("a", "2026-12-22"); // 22~31 → 10일
		addJudgment("a", "2026-12-22", 1);
		addCheck("a", "2026-12-31");
		await handleScheduled(controller(JUDGE_CRON, LAST_JUDGE_AT), env());
		expect(resultsOf()).toEqual([{ user_id: "a", success_days: 2, joined_days: 10, computed_at: LAST_JUDGE_AT }]);
	});

	it("목표를 고치기 전 기록은 성공 일수와 참여 일수에서 뺀다", async () => {
		addGoalUser("a", "2026-12-30"); // 12/30 에 고쳐 다시 시작
		for (const day of ["27", "28", "29"]) addJudgment("a", `2026-12-${day}`, 1);
		addJudgment("a", "2026-12-30", 0);
		addCheck("a", "2026-12-31");
		await handleScheduled(controller(JUDGE_CRON, LAST_JUDGE_AT), env());
		expect(resultsOf()).toEqual([{ user_id: "a", success_days: 1, joined_days: 2, computed_at: LAST_JUDGE_AT }]);
	});

	it("두 번 돌아도 같은 결과", async () => {
		addGoalUser("a", "2026-12-30");
		addCheck("a", "2026-12-30");
		addJudgment("a", "2026-12-30", 1);
		await handleScheduled(controller(JUDGE_CRON, LAST_JUDGE_AT), env());
		await handleScheduled(controller(JUDGE_CRON, LAST_JUDGE_AT), env());
		expect(resultsOf()).toEqual([{ user_id: "a", success_days: 1, joined_days: 2, computed_at: LAST_JUDGE_AT }]);
	});

	describe("베팅 수", () => {
		function addBettor(id: string) {
			db.sql.prepare("INSERT INTO users (id, display_name, created_at) VALUES (?, ?, 0)").run(id, `이름${id}`);
		}

		function addBet(owner: string, bettor: string, round: 0 | 1, pick: "success" | "fail") {
			db.sql
				.prepare("INSERT INTO bets (owner_id, bettor_id, goal_round, pick, created_at, updated_at) VALUES (?, ?, ?, ?, 0, 0)")
				.run(owner, bettor, round, pick);
		}

		function betsOf() {
			return db.sql
				.prepare("SELECT user_id, bets_success, bets_fail FROM results ORDER BY user_id")
				.all()
				.map((r) => ({ ...r }));
		}

		it("목표를 고치기 전에 건 베팅('목표 바뀜')은 세지 않는다", async () => {
			addGoalUser("a", "2026-12-22");
			addGoalUser("b", "2026-12-22");
			["f1", "f2", "f3"].forEach(addBettor);
			db.sql.prepare("UPDATE goals SET edited_at = 1 WHERE user_id = 'a'").run();
			addBet("a", "f1", 0, "success");
			addBet("a", "f2", 0, "fail");
			addBet("a", "f1", 1, "fail");
			addBet("a", "f2", 1, "success");
			addBet("a", "f3", 1, "success");
			addBet("b", "f1", 0, "fail");
			await handleScheduled(controller(JUDGE_CRON, LAST_JUDGE_AT), env());
			expect(betsOf()).toEqual([
				{ user_id: "a", bets_success: 2, bets_fail: 1 },
				{ user_id: "b", bets_success: 0, bets_fail: 1 },
			]);
		});

		it("탈퇴한 친구가 건 베팅도 센다", async () => {
			addGoalUser("a", "2026-12-22");
			["f1", "f2", "f3"].forEach(addBettor);
			addBet("a", "f1", 0, "success");
			addBet("a", "f2", 0, "success");
			addBet("a", "f3", 0, "fail");
			db.sql.prepare("DELETE FROM users WHERE id IN ('f1', 'f2')").run();
			await handleScheduled(controller(JUDGE_CRON, LAST_JUDGE_AT), env());
			expect(betsOf()).toEqual([{ user_id: "a", bets_success: 2, bets_fail: 1 }]);
		});

		it("베팅이 없으면 0, 0", async () => {
			addGoalUser("a", "2026-12-31");
			await handleScheduled(controller(JUDGE_CRON, LAST_JUDGE_AT), env());
			expect(betsOf()).toEqual([{ user_id: "a", bets_success: 0, bets_fail: 0 }]);
		});

		it("다시 돌아도 같은 값으로 덮어쓴다", async () => {
			addGoalUser("a", "2026-12-22");
			addBettor("f1");
			addBettor("f2");
			addBet("a", "f1", 0, "success");
			addBet("a", "f2", 0, "fail");
			// 완료 기록 때문에 cron 은 다시 돌지 않으므로 판정 함수를 직접 두 번 부른다.
			await judgeDay(db.d1, SEASON_LAST_DAY, LAST_JUDGE_AT);
			await judgeDay(db.d1, SEASON_LAST_DAY, LAST_JUDGE_AT);
			expect(betsOf()).toEqual([{ user_id: "a", bets_success: 1, bets_fail: 1 }]);
			expect(db.sql.prepare("SELECT COUNT(*) AS n FROM results").get()).toEqual({ n: 1 });
		});
	});

	it("12/31 이 아닌 날에는 결과를 쓰지 않는다", async () => {
		addGoalUser("a", "2026-12-22");
		await handleScheduled(controller(JUDGE_CRON, Date.UTC(2026, 11, 30, 19, 5)), env()); // 12-30 확정
		expect(judgmentsOf("2026-12-30")).toEqual([{ user_id: "a", success: 0 }]);
		expect(resultsOf()).toEqual([]);
	});
});

describe("cron 실패 알림", () => {
	const WEBHOOK = "https://discord.test/api/webhooks/1/abc";

	function alertCalls() {
		return fetchMock.mock.calls.filter(([url]) => url === WEBHOOK);
	}

	function alertBody(i = 0) {
		const init = alertCalls()[i]?.[1] as RequestInit;
		return JSON.parse(String(init.body)) as {
			allowed_mentions: unknown;
			embeds: { title: string; description: string; fields: { name: string; value: string }[] }[];
		};
	}

	it("판정 확정이 실패하면 어느 작업이 왜 실패했는지 보내고 에러를 다시 던진다", async () => {
		db.sql.exec("DROP TABLE judgments");
		await expect(handleScheduled(controller(JUDGE_CRON, JUDGE_AT), env({ ALERT_WEBHOOK_URL: WEBHOOK }))).rejects.toThrow(
			/judgments/,
		);
		expect(alertCalls()).toHaveLength(1);
		const body = alertBody();
		expect(body.embeds[0]?.title).toBe("cron 실패: 판정 확정");
		expect(body.embeds[0]?.description).toMatch(/no such table: judgments/);
		expect(body.embeds[0]?.fields).toContainEqual({ name: "판정일", value: JUDGED, inline: true });
		expect(body.allowed_mentions).toEqual({ parse: [] });
	});

	it("사전 생성이 실패해도 알린다", async () => {
		db.sql.exec("DROP TABLE ai_usage");
		await expect(handleScheduled(controller(PREGEN_CRON), env({ ALERT_WEBHOOK_URL: WEBHOOK }))).rejects.toThrow();
		expect(alertCalls()).toHaveLength(1);
		expect(alertBody().embeds[0]?.title).toBe("cron 실패: 문구 사전 생성");
	});

	it("성공하면 알리지 않는다", async () => {
		addGoalUser("a", "2026-12-22");
		await handleScheduled(controller(JUDGE_CRON, JUDGE_AT), env({ ALERT_WEBHOOK_URL: WEBHOOK }));
		expect(alertCalls()).toHaveLength(0);
	});

	it("웹훅 URL 이 없으면 보내지 않고 원래 에러만 던진다", async () => {
		db.sql.exec("DROP TABLE judgments");
		await expect(handleScheduled(controller(JUDGE_CRON, JUDGE_AT), env())).rejects.toThrow(/judgments/);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("웹훅 전송이 실패해도 원래 에러를 던진다", async () => {
		db.sql.exec("DROP TABLE judgments");
		fetchMock.mockRejectedValue(new Error("network down"));
		await expect(handleScheduled(controller(JUDGE_CRON, JUDGE_AT), env({ ALERT_WEBHOOK_URL: WEBHOOK }))).rejects.toThrow(
			/judgments/,
		);
	});

	describe("같은 에러 묶기", () => {
		const MIN = 60_000;
		const failPregen = (at: number) =>
			handleScheduled(controller(PREGEN_CRON, at), env({ ALERT_WEBHOOK_URL: WEBHOOK })).catch(() => {});

		it("사전 생성이 매분 같은 에러로 실패해도 1시간에 한 번만 보내고, 다음 알림에 묶인 횟수를 적는다", async () => {
			db.sql.exec("DROP TABLE ai_usage");
			for (let i = 0; i < 60; i++) await failPregen(NOW + i * MIN);
			expect(alertCalls()).toHaveLength(1);
			expect(alertBody(0).embeds[0]?.fields.some((f) => f.name === "묶인 알림")).toBe(false);

			await failPregen(NOW + 60 * MIN);
			expect(alertCalls()).toHaveLength(2);
			expect(alertBody(1).embeds[0]?.fields).toContainEqual({
				name: "묶인 알림",
				value: "직전 알림 뒤 같은 에러 59번 더",
				inline: false,
			});
		});

		it("작업이 다르거나 에러가 다르면 따로 보낸다", async () => {
			db.sql.exec("DROP TABLE ai_usage");
			await failPregen(NOW);
			db.sql.exec("DROP TABLE judgments");
			await handleScheduled(controller(JUDGE_CRON, NOW + MIN), env({ ALERT_WEBHOOK_URL: WEBHOOK })).catch(() => {});
			expect(alertCalls()).toHaveLength(2);
			expect(alertBody(1).embeds[0]?.title).toBe("cron 실패: 판정 확정");
		});

		it("메시지 속 숫자만 다른 에러는 같은 에러로 본다", () => {
			expect(errorSignature(new Error("D1 timeout after 3012ms (user 42)"))).toBe(
				errorSignature(new Error("D1 timeout after 30000ms (user 7)")),
			);
			expect(errorSignature(new Error("a"))).not.toBe(errorSignature(new Error("b")));
		});

		it("알림 기록 표를 못 써도(D1 장애) 메모리로 묶어서 보낸다", async () => {
			db.sql.exec("DROP TABLE ai_usage");
			db.sql.exec("DROP TABLE cron_alerts");
			for (let i = 0; i < 5; i++) await failPregen(NOW + i * MIN);
			expect(alertCalls()).toHaveLength(1);
		});

		it("웹훅 URL 이 없으면 알림 기록도 남기지 않는다", async () => {
			db.sql.exec("DROP TABLE ai_usage");
			await handleScheduled(controller(PREGEN_CRON), env()).catch(() => {});
			expect(db.sql.prepare("SELECT COUNT(*) AS n FROM cron_alerts").get()).toEqual({ n: 0 });
		});
	});
});

describe("판정 완료 기록(/api/health/cron 용)", () => {
	function runsOf() {
		return db.sql.prepare("SELECT job, judge_date FROM cron_runs ORDER BY judge_date").all().map((r) => ({ ...r }));
	}

	it("판정이 끝나면 그 판정일 완료 기록을 남긴다(참여자가 없어도)", async () => {
		await handleScheduled(controller(JUDGE_CRON, JUDGE_AT), env());
		expect(runsOf()).toEqual([{ job: "judge", judge_date: JUDGED }]);
	});

	it("다시 돌아도 기록은 하나다", async () => {
		addGoalUser("a", "2026-12-22");
		await handleScheduled(controller(JUDGE_CRON, JUDGE_AT), env());
		await handleScheduled(controller(JUDGE_CRON, JUDGE_AT), env());
		expect(runsOf()).toHaveLength(1);
	});

	it("판정 수가 참여자 수보다 적으면 실패로 알리고 완료 기록을 남기지 않는다", async () => {
		addGoalUser("a", "2026-12-22");
		addGoalUser("b", "2026-12-22");
		// 판정된 뒤 목표를 고친 사람의 판정이 빠진 판정을 가리지 않는다
		addGoalUser("edited", "2026-12-25");
		db.sql.prepare("INSERT INTO judgments (user_id, judge_date, success) VALUES ('edited', ?, 1)").run(JUDGED);
		// 판정 SQL 이 한 사람을 빠뜨린 상황을 흉내 낸다: b 의 판정 쓰기를 막는다.
		db.sql.exec(
			`CREATE TRIGGER skip_b BEFORE INSERT ON judgments WHEN NEW.user_id = 'b' BEGIN SELECT RAISE(IGNORE); END`,
		);
		const WEBHOOK = "https://discord.test/api/webhooks/1/abc";
		await expect(handleScheduled(controller(JUDGE_CRON, JUDGE_AT), env({ ALERT_WEBHOOK_URL: WEBHOOK }))).rejects.toThrow(
			/판정 1 \/ 참여 2/,
		);
		expect(runsOf()).toEqual([]);
		expect(fetchMock.mock.calls.some(([url]) => url === WEBHOOK)).toBe(true);
	});

	it("완료 기록이 있으면 뒤 실행은 판정을 다시 돌지 않는다", async () => {
		addGoalUser("a", "2026-12-22");
		await handleScheduled(controller(JUDGE_CRON, JUDGE_AT), env());
		// 완료 뒤 참여자가 생긴 것처럼 꾸며도 04:20 실행은 건너뛴다.
		addGoalUser("late", "2026-12-22");
		await handleScheduled(controller(JUDGE_CRON, JUDGE_AT + 15 * 60_000), env());
		expect(judgmentsOf()).toEqual([{ user_id: "a", success: 0 }]);
	});

	it("첫 실행이 실패하면 다음 실행이 확정하고 완료 기록을 남긴다", async () => {
		addGoalUser("a", "2026-12-22");
		db.sql.exec("ALTER TABLE judgments RENAME TO judgments_off");
		await expect(handleScheduled(controller(JUDGE_CRON, JUDGE_AT), env())).rejects.toThrow(/judgments/);
		expect(runsOf()).toEqual([]);
		db.sql.exec("ALTER TABLE judgments_off RENAME TO judgments");
		await handleScheduled(controller(JUDGE_CRON, JUDGE_AT + 15 * 60_000), env());
		expect(judgmentsOf()).toEqual([{ user_id: "a", success: 0 }]);
		expect(runsOf()).toEqual([{ job: "judge", judge_date: JUDGED }]);
	});

	it("마지막 재시도(KST 05:50)도 같은 판정일을 확정한다", async () => {
		addGoalUser("a", "2026-12-22");
		addCheck("a", JUDGED);
		// 12-25 05:50 KST = 12-24 20:50 UTC
		await handleScheduled(controller(JUDGE_CRON, Date.UTC(2026, 11, 24, 20, 50)), env());
		expect(judgmentsOf()).toEqual([{ user_id: "a", success: 1 }]);
		expect(runsOf()).toEqual([{ job: "judge", judge_date: JUDGED }]);
	});

	it("시즌 결과는 뒤 실행이 덮어쓰지 않는다", async () => {
		const LAST = Date.UTC(2026, 11, 31, 19, 5);
		addGoalUser("a", "2026-12-31");
		await handleScheduled(controller(JUDGE_CRON, LAST), env());
		await handleScheduled(controller(JUDGE_CRON, LAST + 15 * 60_000), env());
		expect(db.sql.prepare("SELECT computed_at FROM results WHERE user_id = 'a'").get()).toEqual({ computed_at: LAST });
	});

	it("시즌이 끝난 날(1/1)은 판정 없이 완료로 기록한다", async () => {
		addGoalUser("a", "2026-12-22", "2027-01-05");
		await handleScheduled(controller(JUDGE_CRON, Date.UTC(2027, 0, 1, 19, 5)), env());
		expect(runsOf()).toEqual([{ job: "judge", judge_date: "2027-01-01" }]);
	});
});
