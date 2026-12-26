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

async function addBet(ownerId: string, name: string, pick: "success" | "fail", at: number, round = 0): Promise<string> {
	const bettor = await newUser();
	db.sql.prepare("UPDATE users SET display_name = ? WHERE id = ?").run(name, bettor);
	db.sql
		.prepare("INSERT INTO bets (owner_id, bettor_id, goal_round, pick, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
		.run(ownerId, bettor, round, pick, at, at);
	return bettor;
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
				supporterNames: [],
			},
		});
	});

	it("50% 미만이면 미만에 건 베팅이 적중하고, 판정이 빠진 날은 실패로 보인다", async () => {
		const u = await newUser();
		addGoal(u, "매일 기타", "2026-12-27");
		addDay(u, "2026-12-27", false);
		addDay(u, "2026-12-28", true);
		addDay(u, "2026-12-29", false);
		// 12/30 판정 없음
		addDay(u, "2026-12-31", true);
		addResult(u, 2, 5, 3, 1);
		const { body } = await result(u);
		expect(body).toMatchObject({
			status: "ready",
			successDays: 2,
			joinedDays: 5,
			success: false,
			comment: resultComment(2, 5),
			betCounts: { success: 3, fail: 1 },
			correctBets: 1,
		});
		expect((body.days as { result: string }[]).map((d) => d.result)).toEqual(["fail", "success", "fail", "fail", "success"]);
	});

	it("성공에 건 친구 이름을 먼저 건 순으로 3명까지, 실패에 건 친구·탈퇴한 친구·다른 사람에게 건 친구는 뺀다", async () => {
		const u = await newUser();
		const other = await newUser();
		addGoal(u, "매일 기타", "2026-12-31");
		addGoal(other, "매일 달리기", "2026-12-31");
		await addBet(u, "둘째", "success", 2);
		await addBet(u, "첫째", "success", 1);
		await addBet(u, "틀림", "fail", 3);
		await addBet(other, "남의친구", "success", 1);
		const left = await addBet(u, "탈퇴", "success", 4);
		db.sql.prepare("UPDATE bets SET bettor_id = NULL WHERE bettor_id = ?").run(left);
		await addBet(u, "셋째", "success", 5);
		await addBet(u, "넷째", "success", 6);
		addResult(u, 1, 1, 5, 1);
		expect((await result(u)).body).toMatchObject({ correctBets: 5, supporterNames: ["첫째", "둘째", "셋째"] });
	});

	it("목표를 고치기 전에 건 친구는 이름에서 뺀다", async () => {
		const u = await newUser();
		addGoal(u, "매일 기타", "2026-12-31");
		db.sql.prepare("UPDATE goals SET edited_at = 1 WHERE user_id = ?").run(u);
		await addBet(u, "예전", "success", 1, 0);
		await addBet(u, "지금", "success", 2, 1);
		addResult(u, 1, 1, 1, 0);
		expect((await result(u)).body).toMatchObject({ supporterNames: ["지금"] });
	});

	it("실패해도 성공에 걸어 준 친구 이름만 준다", async () => {
		const u = await newUser();
		addGoal(u, "매일 기타", "2026-12-31");
		await addBet(u, "지훈", "fail", 1);
		await addBet(u, "수아", "success", 2);
		addResult(u, 0, 1, 1, 1);
		expect((await result(u)).body).toMatchObject({ correctBets: 1, supporterNames: ["수아"] });
	});

	it("다른 사용자의 목표·기록·결과가 섞이지 않는다", async () => {
		const a = await newUser();
		const b = await newUser();
		addGoal(a, "매일 기타", "2026-12-30");
		addGoal(b, "매일 달리기", "2026-12-30");
		addDay(a, "2026-12-30", true, "a 기록");
		addDay(b, "2026-12-30", true, "b 기록");
		addDay(b, "2026-12-31", true, "b 기록 2");
		addResult(a, 1, 2, 4, 0);
		addResult(b, 2, 2, 0, 5);
		expect((await result(a)).body).toMatchObject({
			goal: "매일 기타",
			successDays: 1,
			days: [
				{ date: "2026-12-30", result: "success", note: "a 기록" },
				{ date: "2026-12-31", result: "fail", note: null },
			],
			betCounts: { success: 4, fail: 0 },
			correctBets: 4,
		});
	});
});
