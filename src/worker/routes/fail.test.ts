import { beforeEach, describe, expect, it } from "vitest";
import { createUser } from "../accounts.ts";
import { createTestD1, type TestD1 } from "../ai/d1-sqlite.test-helper.ts";
import type { AppEnv } from "../env.ts";
import { judgeDay } from "../judge.ts";
import { issueSession } from "../session.ts";
import { handleCheck } from "./check.ts";
import { handleFail } from "./fail.ts";
import { handleHome } from "./home.ts";

const PROD = "https://neutsaeng.conoz.workers.dev";
const kst = (s: string) => new Date(`${s}+09:00`);
const AT = kst("2026-12-26T21:00:00");

let db: TestD1;

beforeEach(() => {
	db = createTestD1();
});

function env(): AppEnv {
	return { DB: db.d1, APP_ORIGIN: PROD, SESSION_SIGNING_KEY: "test-signing-key" } as unknown as AppEnv;
}

async function userWithGoal(startDate = "2026-12-22"): Promise<string> {
	const userId = await createUser(db.d1, "kakao", `k-${crypto.randomUUID()}`, AT);
	db.sql
		.prepare("INSERT INTO goals (user_id, text, start_date, end_date, created_at, updated_at) VALUES (?, '매일 기타', ?, '2026-12-31', 0, 0)")
		.run(userId, startDate);
	return userId;
}

async function call(handler: typeof handleFail, method: string, userId: string | undefined, now = AT) {
	const headers: Record<string, string> = {};
	if (userId) headers.cookie = (await issueSession(env(), userId, now)).map((c) => c.split(";")[0]).join("; ");
	const res = await handler(new Request(`${PROD}/api/x`, { method, headers }), env(), now);
	return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}
const fail = (userId?: string, now?: Date) => call(handleFail, "POST", userId, now);
const check = (userId: string, now?: Date) => call(handleCheck, "POST", userId, now);
const home = (userId: string, now?: Date) => call(handleHome, "GET", userId, now);
const count = (table: "checks" | "day_fails" | "judgments", userId: string) =>
	(db.sql.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE user_id = ?`).get(userId) as { n: number }).n;

describe("POST /api/fail", () => {
	it("로그인 안 했으면 401, 목표가 없으면 404, 참여 기간 밖이면 400", async () => {
		expect((await fail()).status).toBe(401);
		const noGoal = await createUser(db.d1, "kakao", "k-nogoal", AT);
		expect(await fail(noGoal)).toEqual({ status: 404, body: { ok: false, error: "no_goal" } });
		expect(await fail(await userWithGoal("2026-12-27"))).toEqual({ status: 400, body: { ok: false, error: "not_in_period" } });
	});

	it("오늘을 실패로 남기고, 다시 눌러도 같다. 판정은 쓰지 않는다", async () => {
		const u = await userWithGoal();
		expect(await fail(u)).toEqual({ status: 200, body: { ok: true, judgeDate: "2026-12-26" } });
		expect((await fail(u)).status).toBe(200);
		expect(count("day_fails", u)).toBe(1);
		expect(count("judgments", u)).toBe(0);
		expect((await home(u)).body).toMatchObject({ todayCheck: null, todayFailed: true, todayCopy: null });
	});

	it("실패로 남긴 날은 체크를 받지 않고, 체크한 날은 실패를 받지 않는다", async () => {
		const failed = await userWithGoal();
		await fail(failed);
		expect(await check(failed)).toEqual({ status: 409, body: { ok: false, error: "already_failed" } });
		expect(count("checks", failed)).toBe(0);

		const checked = await userWithGoal();
		await check(checked);
		expect(await fail(checked)).toEqual({ status: 409, body: { ok: false, error: "already_checked" } });
		expect(count("day_fails", checked)).toBe(0);
		expect((await home(checked)).body).toMatchObject({ todayFailed: false });
	});

	it("새벽 4시 경계: 03:59:59 는 전날 몫이라 04:00:00 부터 새로 체크할 수 있다", async () => {
		const u = await userWithGoal();
		expect((await fail(u, kst("2026-12-27T03:59:59"))).body).toMatchObject({ judgeDate: "2026-12-26" });
		expect((await home(u, kst("2026-12-27T04:00:00"))).body).toMatchObject({ todayFailed: false });
		expect((await check(u, kst("2026-12-27T04:00:00"))).status).toBe(200);
	});

	it("판정 cron 이 실패로 확정한다", async () => {
		const u = await userWithGoal();
		await fail(u);
		await judgeDay(db.d1, "2026-12-26", 0);
		expect(db.sql.prepare("SELECT success FROM judgments WHERE user_id = ?").get(u)).toEqual({ success: 0 });
	});

	it("다른 사람의 오늘은 그대로고, 탈퇴하면 지워진다", async () => {
		const u = await userWithGoal();
		const other = await userWithGoal();
		await fail(u);
		expect((await home(other)).body).toMatchObject({ todayFailed: false });
		db.sql.prepare("DELETE FROM users WHERE id = ?").run(u);
		expect(count("day_fails", u)).toBe(0);
	});
});
