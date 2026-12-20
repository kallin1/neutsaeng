import { beforeEach, describe, expect, it } from "vitest";
import { createUser } from "../accounts.ts";
import { createTestD1, type TestD1 } from "../ai/d1-sqlite.test-helper.ts";
import type { AppEnv } from "../env.ts";
import { issueSession } from "../session.ts";
import { handleMe } from "./me.ts";

const PROD = "https://neutsaeng.conoz.workers.dev";
const LOCAL = "http://localhost:5173";

let db: TestD1;

beforeEach(() => {
	db = createTestD1();
});

function env(origin = PROD): AppEnv {
	return { DB: db.d1, APP_ORIGIN: origin, DEV_MODE: origin === LOCAL ? "1" : "0", SESSION_SIGNING_KEY: "test-signing-key" } as unknown as AppEnv;
}

async function sessionCookie(userId: string, origin = PROD): Promise<string> {
	return (await issueSession(env(origin), userId, new Date())).map((c) => c.split(";")[0]).join("; ");
}

function get(cookie?: string): Request {
	return new Request(`${PROD}/api/me`, cookie ? { headers: { cookie } } : {});
}

describe("GET /api/me", () => {
	it("로그인한 사용자의 표시 이름과 제공자", async () => {
		const userId = await createUser(db.d1, "google", "g-1", new Date());
		const res = await handleMe(get(await sessionCookie(userId)), env());
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ ok: true, user: { displayName: "참여자", provider: "google" } });
	});

	it("로그인 안 했으면 401", async () => {
		expect((await handleMe(get(), env())).status).toBe(401);
	});

	it("탈퇴해 사용자가 없으면 남은 토큰이 있어도 401", async () => {
		const userId = await createUser(db.d1, "kakao", "k-1", new Date());
		const cookie = await sessionCookie(userId);
		db.sql.prepare("DELETE FROM users WHERE id = ?").run(userId);
		expect((await handleMe(get(cookie), env())).status).toBe(401);
	});

	it("로컬에서 세션이 없으면 개발용 사용자(아직 DB 에 없어도)", async () => {
		const res = await handleMe(get(), env(LOCAL));
		expect(await res.json()).toEqual({ ok: true, user: { displayName: "개발", provider: null } });
	});
});
