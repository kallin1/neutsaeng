import { beforeEach, describe, expect, it } from "vitest";
import { resultComment } from "../../copy/result.ts";
import { createUser } from "../accounts.ts";
import { createTestD1, type TestD1 } from "../ai/d1-sqlite.test-helper.ts";
import type { AppEnv } from "../env.ts";
import { issueSession } from "../session.ts";
import { handleResult } from "./result.ts";

const PROD = "https://neutsaeng.conoz.workers.dev";
const kst = (s: string) => new Date(`${s}+09:00`);
const AFTER = kst("2027-01-01T09:00:00");

let db: TestD1;

beforeEach(() => {
	db = createTestD1();
});

function env(): AppEnv {
	return { DB: db.d1, APP_ORIGIN: PROD, SESSION_SIGNING_KEY: "test-signing-key" } as unknown as AppEnv;
}

async function newUser(): Promise<string> {
	return createUser(db.d1, "kakao", `k-${crypto.randomUUID()}`, kst("2026-12-23T12:00:00"));
}

function addGoal(userId: string, text: string, startDate: string) {
	db.sql
		.prepare("INSERT INTO goals (user_id, text, start_date, end_date, created_at, updated_at) VALUES (?, ?, ?, '2026-12-31', 0, 0)")
		.run(userId, text, startDate);
}

function addDay(userId: string, date: string, success: boolean, note: string | null = null) {
	db.sql.prepare("INSERT INTO judgments (user_id, judge_date, success) VALUES (?, ?, ?)").run(userId, date, success ? 1 : 0);
	if (success) {
		db.sql.prepare("INSERT INTO checks (user_id, judge_date, checked_at, note) VALUES (?, ?, 0, ?)").run(userId, date, note);
	}
}

function addResult(userId: string, successDays: number, joinedDays: number, betsSuccess = 0, betsFail = 0) {
	db.sql
		.prepare(
			"INSERT INTO results (user_id, success_days, joined_days, bets_success, bets_fail, computed_at) VALUES (?, ?, ?, ?, ?, 0)",
		)
		.run(userId, successDays, joinedDays, betsSuccess, betsFail);
}

async function result(userId: string | null, now = AFTER) {
	const headers: HeadersInit = {};
	if (userId) headers.cookie = (await issueSession(env(), userId, now)).map((c) => c.split(";")[0]).join("; ");
	const res = await handleResult(new Request(`${PROD}/api/result`, { headers }), env(), now);
	return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

describe("GET /api/result", () => {
	it("로그인 안 했으면 401", async () => {
		expect((await result(null)).status).toBe(401);
	});

	it("목표가 없으면 404", async () => {
		const u = await newUser();
		expect(await result(u)).toEqual({ status: 404, body: { ok: false, error: "no_goal" } });
	});

	it("1/1 03:59:59 에는 결과가 있어도 집계 중", async () => {
		const u = await newUser();
		addGoal(u, "매일 기타", "2026-12-31");
		addResult(u, 1, 1);
		expect(await result(u, kst("2027-01-01T03:59:59"))).toEqual({ status: 200, body: { ok: true, status: "pending" } });
	});

	it("1/1 04:00:00 뒤라도 cron 이 결과를 쓰기 전이면 집계 중", async () => {
		const u = await newUser();
		addGoal(u, "매일 기타", "2026-12-31");
		expect(await result(u, kst("2027-01-01T04:00:00"))).toEqual({ status: 200, body: { ok: true, status: "pending" } });
	});

	it("1/1 04:00:00 에 결과가 있으면 보여 준다", async () => {
		const u = await newUser();
		addGoal(u, "매일 기타", "2026-12-31");
		addDay(u, "2026-12-31", true);
		addResult(u, 1, 1);
		expect((await result(u, kst("2027-01-01T04:00:00"))).body).toMatchObject({ status: "ready" });
	});

	it("시즌 성공이면 성공에 건 베팅이 적중", async () => {
		const u = await newUser();
		addGoal(u, "매일 기타", "2026-12-29");
		addDay(u, "2026-12-29", true, "코드 연습");
		addDay(u, "2026-12-30", true);
		addDay(u, "2026-12-31", true, "한 곡 완주");
		addResult(u, 3, 3, 2, 1);
		expect(await result(u)).toEqual({
			status: 200,
			body: {
				ok: true,
				status: "ready",
				goal: "매일 기타",
				startDate: "2026-12-29",
				endDate: "2026-12-31",
				successDays: 3,
				joinedDays: 3,
				success: true,
				days: [
					{ date: "2026-12-29", result: "success", note: "코드 연습" },
					{ date: "2026-12-30", result: "success", note: null },
					{ date: "2026-12-31", result: "success", note: "한 곡 완주" },
				],
				comment: resultComment(3, 3),
				betCounts: { success: 2, fail: 1 },
				correctBets: 2,
			},
		});
	});

	it("시즌 실패면 실패에 건 베팅이 적중하고, 판정이 빠진 날은 실패로 보인다", async () => {
		const u = await newUser();
		addGoal(u, "매일 기타", "2026-12-28");
		addDay(u, "2026-12-28", true);
		addDay(u, "2026-12-29", false);
		// 12/30 판정 없음
		addDay(u, "2026-12-31", true);
		addResult(u, 2, 4, 3, 1);
		const { body } = await result(u);
		expect(body).toMatchObject({
			status: "ready",
			successDays: 2,
			joinedDays: 4,
			success: false,
			comment: resultComment(2, 4),
			betCounts: { success: 3, fail: 1 },
			correctBets: 1,
		});
		expect((body.days as { result: string }[]).map((d) => d.result)).toEqual(["success", "fail", "fail", "success"]);
	});

	it("다른 사용자의 목표·기록·결과가 섞이지 않는다", async () => {
		const a = await newUser();
		const b = await newUser();
		addGoal(a, "매일 기타", "2026-12-30");
		addGoal(b, "매일 달리기", "2026-12-30");
		addDay(a, "2026-12-30", true, "a 기록");
		addDay(b, "2026-12-30", true, "b 기록");
		addDay(b, "2026-12-31", true, "b 기록 2");
		addResult(a, 1, 2, 0, 4);
		addResult(b, 2, 2, 5, 0);
		expect((await result(a)).body).toMatchObject({
			goal: "매일 기타",
			successDays: 1,
			days: [
				{ date: "2026-12-30", result: "success", note: "a 기록" },
				{ date: "2026-12-31", result: "fail", note: null },
			],
			betCounts: { success: 0, fail: 4 },
			correctBets: 4,
		});
	});
});
