import { beforeEach, describe, expect, it } from "vitest";
import { createUser } from "../accounts.ts";
import { createTestD1, type TestD1 } from "../ai/d1-sqlite.test-helper.ts";
import type { AppEnv } from "../env.ts";
import { issueSession } from "../session.ts";
import { handleMe, handleUpdateMe } from "./me.ts";

const PROD = "https://neutsaeng.conoz.workers.dev";
const LOCAL = "http://localhost:5173";

let db: TestD1;

beforeEach(() => {
	db = createTestD1();
});

function env(origin = PROD): AppEnv {
	return { DB: db.d1, APP_ORIGIN: origin, SESSION_SIGNING_KEY: "test-signing-key" } as unknown as AppEnv;
}

async function sessionCookie(userId: string, origin = PROD): Promise<string> {
	return (await issueSession(env(origin), userId, new Date())).map((c) => c.split(";")[0]).join("; ");
}

function get(cookie?: string): Request {
	return new Request(`${PROD}/api/me`, cookie ? { headers: { cookie } } : {});
}

describe("GET /api/me", () => {
	it("계정 정보만 준다(홈 데이터는 /api/home)", async () => {
		const userId = await createUser(db.d1, "google", "g-1", new Date("2026-12-24T21:00:00+09:00"));
		const res = await handleMe(get(await sessionCookie(userId)), env());
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ ok: true, user: { displayName: "참여자", provider: "google", joinedDate: "2026-12-24" } });
	});

	it("가입일은 가입 시각의 판정일(새벽 4시 전이면 전날)", async () => {
		const userId = await createUser(db.d1, "google", "g-joined", new Date("2026-12-24T03:59:59+09:00"));
		const body = (await (await handleMe(get(await sessionCookie(userId)), env())).json()) as { user: unknown };
		expect(body.user).toEqual({ displayName: "참여자", provider: "google", joinedDate: "2026-12-23" });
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

	it("로컬에서도 세션이 없으면 401", async () => {
		expect((await handleMe(get(), env(LOCAL))).status).toBe(401);
	});
});

describe("PATCH /api/me", () => {
	async function patch(body: unknown, userId?: string) {
		const headers: Record<string, string> = userId ? { cookie: await sessionCookie(userId) } : {};
		const req = new Request(`${PROD}/api/me`, {
			method: "PATCH",
			headers,
			body: typeof body === "string" ? body : JSON.stringify(body),
		});
		const res = await handleUpdateMe(req, env());
		return { status: res.status, body: (await res.json()) as Record<string, unknown> };
	}
	const nameOf = (id: string) => (db.sql.prepare("SELECT display_name FROM users WHERE id = ?").get(id) as { display_name: string }).display_name;

	it("앞뒤 공백을 빼고 안쪽 공백은 하나로 줄여 저장한다", async () => {
		const u = await createUser(db.d1, "kakao", "k-n1", new Date());
		expect(await patch({ displayName: "  김   지훈 " }, u)).toEqual({ status: 200, body: { ok: true, user: { displayName: "김 지훈" } } });
		expect(nameOf(u)).toBe("김 지훈");
	});

	it("10자까지(이모지도 1자). 비었거나 넘거나 문자열이 아니면 bad_name", async () => {
		const u = await createUser(db.d1, "kakao", "k-n2", new Date());
		expect((await patch({ displayName: "🙂".repeat(10) }, u)).status).toBe(200);
		for (const body of [{ displayName: "가".repeat(11) }, { displayName: "   " }, { displayName: 3 }, {}, "{", { displayName: "줄\n바꿈" }]) {
			expect((await patch(body, u)).body, JSON.stringify(body)).toEqual({ ok: false, error: "bad_name" });
		}
		expect(nameOf(u)).toBe("🙂".repeat(10));
	});

	it("욕이 들어간 이름은 blocked_name", async () => {
		const u = await createUser(db.d1, "kakao", "k-n3", new Date());
		expect(await patch({ displayName: "지랄하네" }, u)).toEqual({ status: 400, body: { ok: false, error: "blocked_name" } });
		expect(nameOf(u)).toBe("참여자");
	});

	it("로그인 안 했거나 탈퇴한 뒤 남은 토큰이면 401", async () => {
		expect((await patch({ displayName: "지훈" })).status).toBe(401);
		const u = await createUser(db.d1, "kakao", "k-n4", new Date());
		const cookie = await sessionCookie(u);
		db.sql.prepare("DELETE FROM users WHERE id = ?").run(u);
		const res = await handleUpdateMe(
			new Request(`${PROD}/api/me`, { method: "PATCH", headers: { cookie }, body: JSON.stringify({ displayName: "지훈" }) }),
			env(),
		);
		expect(res.status).toBe(401);
	});
});
