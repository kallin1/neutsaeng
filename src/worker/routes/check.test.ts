import { beforeEach, describe, expect, it } from "vitest";
import { createUser } from "../accounts.ts";
import { createTestD1, type TestD1 } from "../ai/d1-sqlite.test-helper.ts";
import type { AppEnv } from "../env.ts";
import { issueSession } from "../session.ts";
import { handleCheck } from "./check.ts";

const PROD = "https://neutsaeng.conoz.workers.dev";
const kst = (s: string) => new Date(`${s}+09:00`);
const AT = kst("2026-12-24T21:00:00");

let db: TestD1;

beforeEach(() => {
	db = createTestD1();
});

function env(): AppEnv {
	return { DB: db.d1, APP_ORIGIN: PROD, DEV_MODE: "0", SESSION_SIGNING_KEY: "test-signing-key" } as unknown as AppEnv;
}

async function userWithGoal(startDate = "2026-12-22"): Promise<string> {
	const userId = await createUser(db.d1, "kakao", `k-${crypto.randomUUID()}`, AT);
	db.sql
		.prepare("INSERT INTO goals (user_id, text, start_date, end_date, created_at, updated_at) VALUES (?, ?, ?, '2026-12-31', 0, 0)")
		.run(userId, "매일 기타 연습", startDate);
	return userId;
}

async function send(body: unknown, userId: string | undefined, now: Date) {
	const headers: Record<string, string> = {};
	if (userId) headers.cookie = (await issueSession(env(), userId, now)).map((c) => c.split(";")[0]).join("; ");
	const init: RequestInit = { method: "POST", headers };
	if (body !== undefined) init.body = typeof body === "string" ? body : JSON.stringify(body);
	const res = await handleCheck(new Request(`${PROD}/api/check`, init), env(), now);
	return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

const checkRow = (userId: string, date: string) =>
	db.sql.prepare("SELECT judge_date, checked_at, note FROM checks WHERE user_id = ? AND judge_date = ?").get(userId, date);

describe("POST /api/check", () => {
	it("오늘 판정일로 체크와 한 줄 기록(앞뒤 공백 제거)을 저장한다", async () => {
		const userId = await userWithGoal();
		const res = await send({ note: "  20분 쳤다  " }, userId, AT);
		expect(res).toEqual({
			status: 200,
			body: { ok: true, created: true, check: { judgeDate: "2026-12-24", checkedAt: AT.getTime(), note: "20분 쳤다" } },
		});
		expect(checkRow(userId, "2026-12-24")).toEqual({ judge_date: "2026-12-24", checked_at: AT.getTime(), note: "20분 쳤다" });
	});

	it("한 줄 기록은 선택: 본문이 없거나 비었으면 note 는 null", async () => {
		const a = await userWithGoal();
		const b = await userWithGoal();
		expect((await send(undefined, a, AT)).body).toMatchObject({ ok: true, check: { note: null } });
		expect((await send({ note: "   " }, b, AT)).body).toMatchObject({ ok: true, check: { note: null } });
	});

	it("두 번째 요청은 오류가 아니라 처음 저장한 체크를 그대로 돌려준다", async () => {
		const userId = await userWithGoal();
		await send({ note: "처음" }, userId, AT);
		const later = new Date(AT.getTime() + 60_000);
		const res = await send({ note: "두 번째" }, userId, later);
		expect(res).toEqual({
			status: 200,
			body: { ok: true, created: false, check: { judgeDate: "2026-12-24", checkedAt: AT.getTime(), note: "처음" } },
		});
	});

	it("판정일 경계: 03:59:59 는 전날 몫, 04:00:00 부터 그날", async () => {
		const userId = await userWithGoal();
		expect((await send({}, userId, kst("2026-12-25T03:59:59"))).body).toMatchObject({ check: { judgeDate: "2026-12-24" } });
		expect((await send({}, userId, kst("2026-12-25T04:00:00"))).body).toMatchObject({
			created: true,
			check: { judgeDate: "2026-12-25" },
		});
	});

	it("12/31 → 1/1 경계: 1/1 03:59:59 는 12/31 몫, 04:00:00 부터는 기간 밖", async () => {
		const a = await userWithGoal();
		const b = await userWithGoal();
		expect((await send({}, a, kst("2027-01-01T03:59:59"))).body).toMatchObject({ check: { judgeDate: "2026-12-31" } });
		expect(await send({}, b, kst("2027-01-01T04:00:00"))).toEqual({
			status: 400,
			body: { ok: false, error: "not_in_period" },
		});
	});

	it("목표가 없으면 404 no_goal", async () => {
		const userId = await createUser(db.d1, "kakao", "k-none", AT);
		expect(await send({}, userId, AT)).toEqual({ status: 404, body: { ok: false, error: "no_goal" } });
		expect(checkRow(userId, "2026-12-24")).toBeUndefined();
	});

	it("한 줄 기록이 40자를 넘거나 문자열이 아니거나 JSON 이 깨졌으면 400 bad_note", async () => {
		const userId = await userWithGoal();
		expect((await send({ note: "가".repeat(41) }, userId, AT)).body).toEqual({ ok: false, error: "bad_note" });
		expect((await send({ note: 3 }, userId, AT)).body).toEqual({ ok: false, error: "bad_note" });
		expect((await send("{", userId, AT)).body).toEqual({ ok: false, error: "bad_note" });
		expect(checkRow(userId, "2026-12-24")).toBeUndefined();
		// 40자(이모지도 1자)는 된다.
		expect((await send({ note: "🙂".repeat(40) }, userId, AT)).status).toBe(200);
	});

	it("로그인하지 않았으면 401", async () => {
		expect(await send({}, undefined, AT)).toEqual({ status: 401, body: { ok: false, error: "unauthorized" } });
	});

	it("체크하면 마지막 접속 판정일을 적는다(사전 생성 대상 선정용)", async () => {
		const userId = await userWithGoal();
		await send({}, userId, AT);
		expect(db.sql.prepare("SELECT judge_date FROM last_seen WHERE user_id = ?").get(userId)).toEqual({ judge_date: "2026-12-24" });
	});
});
