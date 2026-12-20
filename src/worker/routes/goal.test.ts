import { beforeEach, describe, expect, it } from "vitest";
import { createUser } from "../accounts.ts";
import { createTestD1, type TestD1 } from "../ai/d1-sqlite.test-helper.ts";
import type { AppEnv } from "../env.ts";
import { issueSession } from "../session.ts";
import { handleGoal } from "./goal.ts";

const PROD = "https://neutsaeng.conoz.workers.dev";
const kst = (s: string) => new Date(`${s}+09:00`);
const REGISTER_AT = kst("2026-12-22T21:00:00");

let db: TestD1;

beforeEach(() => {
	db = createTestD1();
});

function env(): AppEnv {
	return { DB: db.d1, APP_ORIGIN: PROD, DEV_MODE: "0", SESSION_SIGNING_KEY: "test-signing-key" } as unknown as AppEnv;
}

function login(now: Date): Promise<string> {
	return createUser(db.d1, "kakao", `k-${crypto.randomUUID()}`, now);
}

/** 액세스 토큰은 15분이라 요청 시각에 맞춰 발급한다. */
async function sessionCookie(userId: string, now: Date): Promise<string> {
	return (await issueSession(env(), userId, now)).map((c) => c.split(";")[0]).join("; ");
}

type Method = "GET" | "POST" | "PUT";

function call(method: Method, body: unknown, cookie?: string): Request {
	const headers: Record<string, string> = cookie ? { cookie } : {};
	if (method === "GET") return new Request(`${PROD}/api/goal`, { headers });
	return new Request(`${PROD}/api/goal`, { method, headers, body: typeof body === "string" ? body : JSON.stringify(body) });
}

async function send(method: Method, body: unknown, userId: string | undefined, now: Date) {
	const cookie = userId ? await sessionCookie(userId, now) : undefined;
	const res = await handleGoal(call(method, body, cookie), env(), now);
	return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

describe("POST /api/goal", () => {
	it("오늘 판정일부터 12/31까지 저장한다", async () => {
		const userId = await login(REGISTER_AT);
		const res = await send("POST", { text: "  하루 30분 운동  " }, userId, REGISTER_AT);
		expect(res).toEqual({
			status: 200,
			body: { ok: true, goal: { text: "하루 30분 운동", startDate: "2026-12-22", endDate: "2026-12-31", joinedDays: 10 } },
		});
		expect(db.sql.prepare("SELECT text, start_date, end_date FROM goals WHERE user_id = ?").get(userId)).toEqual({
			text: "하루 30분 운동",
			start_date: "2026-12-22",
			end_date: "2026-12-31",
		});
	});

	it("새벽 4시 전이면 전날 판정일로 등록한다", async () => {
		const now = kst("2026-12-23T03:59:59");
		const userId = await login(now);
		const res = await send("POST", { text: "책 20쪽 읽기" }, userId, now);
		expect(res.body.goal).toMatchObject({ startDate: "2026-12-22", joinedDays: 10 });
	});

	it("12/31 에 등록하면 참여 1일", async () => {
		const now = kst("2026-12-31T12:00:00");
		const userId = await login(now);
		const res = await send("POST", { text: "책 20쪽 읽기" }, userId, now);
		expect(res.body.goal).toMatchObject({ startDate: "2026-12-31", joinedDays: 1 });
	});

	it("1/1 새벽 4시부터는 시즌 종료", async () => {
		const before = kst("2027-01-01T03:59:59");
		expect((await send("POST", { text: "책 20쪽 읽기" }, await login(before), before)).status).toBe(200);
		const now = kst("2027-01-01T04:00:00");
		const userId = await login(now);
		expect(await send("POST", { text: "책 20쪽 읽기" }, userId, now)).toMatchObject({ status: 400, body: { error: "season_over" } });
	});

	it("이미 목표가 있으면 409, 기존 목표는 그대로", async () => {
		const userId = await login(REGISTER_AT);
		await send("POST", { text: "하루 30분 운동" }, userId, REGISTER_AT);
		expect(await send("POST", { text: "물 2리터" }, userId, REGISTER_AT)).toMatchObject({ status: 409, body: { error: "goal_exists" } });
		expect(db.sql.prepare("SELECT text FROM goals WHERE user_id = ?").get(userId)).toEqual({ text: "하루 30분 운동" });
	});

	it("비었거나 20자를 넘거나 형식이 틀리면 400", async () => {
		const userId = await login(REGISTER_AT);
		for (const body of [{ text: "   " }, { text: "가".repeat(21) }, { text: 30 }, {}, "not json"]) {
			expect(await send("POST", body, userId, REGISTER_AT)).toMatchObject({ status: 400, body: { error: "bad_goal" } });
		}
		expect((await send("POST", { text: "가".repeat(20) }, userId, REGISTER_AT)).status).toBe(200);
	});

	it("위험한 목표는 저장하지 않는다", async () => {
		const userId = await login(REGISTER_AT);
		expect(await send("POST", { text: "일주일 굶기" }, userId, REGISTER_AT)).toMatchObject({ status: 400, body: { error: "dangerous_goal" } });
		expect(db.sql.prepare("SELECT 1 FROM goals WHERE user_id = ?").get(userId)).toBeUndefined();
	});

	it("로그인 안 했으면 401", async () => {
		expect((await send("POST", { text: "책 20쪽 읽기" }, undefined, REGISTER_AT)).status).toBe(401);
	});

	it("탈퇴해 사용자가 없으면 남은 토큰이 있어도 401", async () => {
		const userId = await login(REGISTER_AT);
		const cookie = await sessionCookie(userId, REGISTER_AT);
		db.sql.prepare("DELETE FROM users WHERE id = ?").run(userId);
		const res = await handleGoal(call("POST", { text: "책 20쪽 읽기" }, cookie), env(), REGISTER_AT);
		expect(res.status).toBe(401);
	});
});

describe("PUT /api/goal", () => {
	const EDIT_AT = kst("2026-12-25T10:00:00");

	async function registered() {
		const userId = await login(REGISTER_AT);
		await send("POST", { text: "하루 30분 운동" }, userId, REGISTER_AT);
		return userId;
	}

	it("고치면 새 목표로 바뀌고 기간은 그대로", async () => {
		const userId = await registered();
		expect(await send("PUT", { text: "하루 40분 운동" }, userId, EDIT_AT)).toEqual({
			status: 200,
			body: { ok: true, goal: { text: "하루 40분 운동", startDate: "2026-12-22", endDate: "2026-12-31", joinedDays: 10 } },
		});
	});

	it("같은 문구면 고친 것으로 치지 않는다", async () => {
		const userId = await registered();
		expect(await send("PUT", { text: "하루 30분 운동" }, userId, EDIT_AT)).toMatchObject({ status: 400, body: { error: "same_goal" } });
		expect((await send("PUT", { text: "하루 40분 운동" }, userId, EDIT_AT)).status).toBe(200);
	});

	it("목표가 없으면 404", async () => {
		const userId = await login(EDIT_AT);
		expect(await send("PUT", { text: "하루 40분 운동" }, userId, EDIT_AT)).toMatchObject({ status: 404, body: { error: "no_goal" } });
	});

	it("위험한 목표로는 고칠 수 없다", async () => {
		const userId = await registered();
		expect(await send("PUT", { text: "일주일 굶기" }, userId, EDIT_AT)).toMatchObject({ status: 400, body: { error: "dangerous_goal" } });
	});

	it("로그인 안 했으면 401", async () => {
		expect((await send("PUT", { text: "하루 40분 운동" }, undefined, EDIT_AT)).status).toBe(401);
	});

	it("고치면 그날 사전 생성 문구만 지우고, 다른 날 문구와 보여준 문구는 둔다", async () => {
		const userId = await registered();
		const insertPregen = db.sql.prepare("INSERT INTO pregen_copies (user_id, judge_date, status, updated_at) VALUES (?, ?, 'done', 0)");
		insertPregen.run(userId, "2026-12-24");
		insertPregen.run(userId, "2026-12-25");
		db.sql
			.prepare("INSERT INTO copies (user_id, judge_date, kind, text, created_at) VALUES (?, '2026-12-25', 'praise', '칭찬', 0)")
			.run(userId);

		await send("PUT", { text: "하루 40분 운동" }, userId, EDIT_AT);
		expect(db.sql.prepare("SELECT judge_date FROM pregen_copies WHERE user_id = ?").all(userId)).toEqual([{ judge_date: "2026-12-24" }]);
		expect(db.sql.prepare("SELECT COUNT(*) AS n FROM copies WHERE user_id = ?").get(userId)).toEqual({ n: 1 });
	});

	it("수정이 거절되면 사전 생성 문구도 그대로", async () => {
		const userId = await registered();
		db.sql.prepare("INSERT INTO pregen_copies (user_id, judge_date, status, updated_at) VALUES (?, '2026-12-25', 'done', 0)").run(userId);
		await send("PUT", { text: "하루 30분 운동" }, userId, EDIT_AT);
		expect(db.sql.prepare("SELECT COUNT(*) AS n FROM pregen_copies WHERE user_id = ?").get(userId)).toEqual({ n: 1 });
	});
});

describe("GET /api/goal", () => {
	it("저장된 목표와 기간을 돌려준다", async () => {
		const userId = await login(REGISTER_AT);
		await send("POST", { text: "하루 30분 운동" }, userId, REGISTER_AT);
		expect(await send("GET", null, userId, kst("2026-12-23T12:00:00"))).toEqual({
			status: 200,
			body: { ok: true, goal: { text: "하루 30분 운동", startDate: "2026-12-22", endDate: "2026-12-31", joinedDays: 10 } },
		});
	});

	it("고친 뒤에는 고친 목표를 돌려준다", async () => {
		const userId = await login(REGISTER_AT);
		await send("POST", { text: "하루 30분 운동" }, userId, REGISTER_AT);
		const editAt = kst("2026-12-25T10:00:00");
		await send("PUT", { text: "하루 40분 운동" }, userId, editAt);
		expect((await send("GET", null, userId, editAt)).body.goal).toMatchObject({ text: "하루 40분 운동" });
	});

	it("목표가 없으면 404", async () => {
		const userId = await login(REGISTER_AT);
		expect(await send("GET", null, userId, REGISTER_AT)).toMatchObject({ status: 404, body: { error: "no_goal" } });
	});

	it("로그인 안 했으면 401", async () => {
		expect((await send("GET", null, undefined, REGISTER_AT)).status).toBe(401);
	});
});
