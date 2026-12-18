import { beforeEach, describe, expect, it } from "vitest";
import { createTestD1, type TestD1 } from "./ai/d1-sqlite.test-helper.ts";
import type { AppEnv } from "./env.ts";
import {
	ACCESS_TTL_MS,
	DEV_USER_ID,
	getSessionUserId,
	hashToken,
	issueSession,
	readSessionUserId,
	REFRESH_TTL_MS,
	revokeSession,
	rotateSession,
	signAccessToken,
	verifyAccessToken,
} from "./session.ts";

const NOW = new Date(Date.UTC(2026, 11, 24, 3));
const KEY = "test-signing-key";
const PROD = "https://neutsaeng.conoz.workers.dev";
const LOCAL = "http://localhost:5173";

let db: TestD1;

beforeEach(() => {
	db = createTestD1();
	db.sql.prepare("INSERT INTO users (id, display_name, created_at) VALUES ('u1', '이름', 0)").run();
});

function env(origin = PROD): AppEnv {
	return { DB: db.d1, APP_ORIGIN: origin, DEV_MODE: origin === LOCAL ? "1" : "0", SESSION_SIGNING_KEY: KEY } as unknown as AppEnv;
}

/** Set-Cookie 값들을 다음 요청의 Cookie 헤더로 */
function cookieHeader(setCookies: readonly string[]): string {
	return setCookies.map((c) => c.split(";")[0]).join("; ");
}

function request(cookie?: string): Request {
	return new Request("https://x/api/me", cookie ? { headers: { cookie } } : {});
}

describe("액세스 토큰", () => {
	it("서명한 토큰은 만료 전까지 user_id 를 돌려준다", async () => {
		const token = await signAccessToken("u1", KEY, NOW);
		expect(await verifyAccessToken(token, KEY, NOW)).toBe("u1");
		expect(await verifyAccessToken(token, KEY, new Date(NOW.getTime() + ACCESS_TTL_MS - 1))).toBe("u1");
	});

	it("만료 시각이 되면 거부", async () => {
		const token = await signAccessToken("u1", KEY, NOW);
		expect(await verifyAccessToken(token, KEY, new Date(NOW.getTime() + ACCESS_TTL_MS))).toBeNull();
	});

	it("다른 키·고친 내용·깨진 형식은 거부", async () => {
		const token = await signAccessToken("u1", KEY, NOW);
		const [, exp, sig] = token.split(".");
		expect(await verifyAccessToken(token, "other-key", NOW)).toBeNull();
		expect(await verifyAccessToken(`${btoa("u2")}.${exp}.${sig}`, KEY, NOW)).toBeNull();
		expect(await verifyAccessToken(`${token.split(".")[0]}.${Number(exp) + 1000}.${sig}`, KEY, NOW)).toBeNull();
		expect(await verifyAccessToken("garbage", KEY, NOW)).toBeNull();
		expect(await verifyAccessToken(`${token}.x`, KEY, NOW)).toBeNull();
	});
});

describe("getSessionUserId", () => {
	it("유효한 세션 쿠키면 그 사용자", async () => {
		const cookies = await issueSession(env(), "u1", NOW);
		expect(await getSessionUserId(request(cookieHeader(cookies)), env(), NOW)).toBe("u1");
	});

	it("운영에서 세션이 없거나 틀리면 null", async () => {
		expect(await getSessionUserId(request(), env(), NOW)).toBeNull();
		expect(await getSessionUserId(request("ns_at=bad"), env(), NOW)).toBeNull();
	});

	it("로컬에서는 세션이 있으면 세션 사용자, 없으면 개발용 사용자", async () => {
		const cookies = await issueSession(env(LOCAL), "u1", NOW);
		expect(await getSessionUserId(request(cookieHeader(cookies)), env(LOCAL), NOW)).toBe("u1");
		expect(await getSessionUserId(request(), env(LOCAL), NOW)).toBe(DEV_USER_ID);
		expect(await readSessionUserId(request(), env(LOCAL), NOW)).toBeNull();
	});

	it("서명 키가 비어 있으면 세션 없음으로 본다", async () => {
		const cookies = await issueSession(env(), "u1", NOW);
		const noKey = { ...env(), SESSION_SIGNING_KEY: "" } as AppEnv;
		expect(await getSessionUserId(request(cookieHeader(cookies)), noKey, NOW)).toBeNull();
	});
});

describe("issueSession", () => {
	it("리프레시 토큰은 해시만 저장한다", async () => {
		const cookies = await issueSession(env(), "u1", NOW);
		const refresh = cookies[1]!.split(";")[0]!.split("=")[1]!;
		const rows = db.sql.prepare("SELECT token_hash, user_id, expires_at FROM refresh_sessions").all();
		expect(rows).toEqual([{ token_hash: await hashToken(refresh), user_id: "u1", expires_at: NOW.getTime() + REFRESH_TTL_MS }]);
	});

	it("쿠키는 HttpOnly·SameSite=Lax, 운영에서만 Secure, 리프레시 토큰은 /auth 에만", async () => {
		const [access, refresh] = await issueSession(env(), "u1", NOW);
		expect(access).toMatch(/^ns_at=.+; Path=\/; Max-Age=900; HttpOnly; SameSite=Lax; Secure$/);
		expect(refresh).toMatch(/^ns_rt=.+; Path=\/auth; Max-Age=2592000; HttpOnly; SameSite=Lax; Secure$/);
		const [localAccess] = await issueSession(env(LOCAL), "u1", NOW);
		expect(localAccess).not.toContain("Secure");
	});

	it("다시 발급할 때 그 사용자의 만료된 세션을 치운다", async () => {
		await issueSession(env(), "u1", NOW);
		await issueSession(env(), "u1", new Date(NOW.getTime() + REFRESH_TTL_MS));
		expect(db.sql.prepare("SELECT COUNT(*) AS n FROM refresh_sessions").get()).toEqual({ n: 1 });
	});

	it("서명 키가 없으면 발급하지 않는다", async () => {
		const noKey = { ...env(), SESSION_SIGNING_KEY: "" } as AppEnv;
		await expect(issueSession(noKey, "u1", NOW)).rejects.toThrow("SESSION_SIGNING_KEY");
	});
});

describe("rotateSession", () => {
	it("쓴 토큰은 지우고 새 세션을 준다. 같은 토큰으로 두 번은 안 된다", async () => {
		const first = cookieHeader(await issueSession(env(), "u1", NOW));
		const rotated = await rotateSession(request(first), env(), NOW);
		expect(rotated?.userId).toBe("u1");
		expect(await getSessionUserId(request(cookieHeader(rotated!.cookies)), env(), NOW)).toBe("u1");
		expect(await rotateSession(request(first), env(), NOW)).toBeNull();
		expect(db.sql.prepare("SELECT COUNT(*) AS n FROM refresh_sessions").get()).toEqual({ n: 1 });
	});

	it("만료된 토큰·없는 토큰은 거부", async () => {
		const cookie = cookieHeader(await issueSession(env(), "u1", NOW));
		expect(await rotateSession(request(cookie), env(), new Date(NOW.getTime() + REFRESH_TTL_MS))).toBeNull();
		expect(await rotateSession(request(), env(), NOW)).toBeNull();
		expect(await rotateSession(request("ns_rt=unknown"), env(), NOW)).toBeNull();
	});

	it("사용자가 지워지면 세션도 지워져 갱신되지 않는다", async () => {
		const cookie = cookieHeader(await issueSession(env(), "u1", NOW));
		db.sql.prepare("DELETE FROM users WHERE id = 'u1'").run();
		expect(await rotateSession(request(cookie), env(), NOW)).toBeNull();
	});
});

describe("revokeSession", () => {
	it("이 기기의 리프레시 토큰만 지운다", async () => {
		const mine = cookieHeader(await issueSession(env(), "u1", NOW));
		await issueSession(env(), "u1", NOW);
		await revokeSession(request(mine), env());
		expect(db.sql.prepare("SELECT COUNT(*) AS n FROM refresh_sessions").get()).toEqual({ n: 1 });
		expect(await rotateSession(request(mine), env(), NOW)).toBeNull();
	});
});
