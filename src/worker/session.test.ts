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
	touchLastSeen,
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

	it("판정일 경계(새벽 4시)를 넘기지 않는다", async () => {
		const kst = (t: string) => new Date(`${t}+09:00`);
		const beforeBoundary = await signAccessToken("u1", KEY, kst("2026-12-25T03:50:00"));
		expect(await verifyAccessToken(beforeBoundary, KEY, kst("2026-12-25T03:59:59"))).toBe("u1");
		expect(await verifyAccessToken(beforeBoundary, KEY, kst("2026-12-25T04:00:00"))).toBeNull();

		const atBoundary = await signAccessToken("u1", KEY, kst("2026-12-25T04:00:00"));
		expect(await verifyAccessToken(atBoundary, KEY, kst("2026-12-25T04:14:59"))).toBe("u1");
		expect(await verifyAccessToken(atBoundary, KEY, kst("2026-12-25T04:15:00"))).toBeNull();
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

	it("판정일 경계 직전에 발급하면 액세스 쿠키도 경계에서 끝난다", async () => {
		const at = new Date("2026-12-25T03:50:00+09:00");
		const [access] = await issueSession(env(), "u1", at);
		expect(access).toMatch(/; Max-Age=600;/);
		const atEdge = new Date("2026-12-25T03:59:59.500+09:00");
		const [edgeAccess] = await issueSession(env(), "u1", atEdge);
		expect(edgeAccess).toMatch(/; Max-Age=1;/);
	});

	it("다시 발급할 때 그 사용자의 만료된 세션을 치운다", async () => {
		await issueSession(env(), "u1", NOW);
		await issueSession(env(), "u1", new Date(NOW.getTime() + REFRESH_TTL_MS));
		expect(db.sql.prepare("SELECT COUNT(*) AS n FROM refresh_sessions").get()).toEqual({ n: 1 });
	});

	it("서명 키가 없으면 아무것도 쓰지 않고 발급하지 않는다", async () => {
		const noKey = { ...env(), SESSION_SIGNING_KEY: "" } as AppEnv;
		await expect(issueSession(noKey, "u1", NOW)).rejects.toThrow("SESSION_SIGNING_KEY");
		expect(db.sql.prepare("SELECT COUNT(*) AS n FROM refresh_sessions").get()).toEqual({ n: 0 });
		expect(db.sql.prepare("SELECT COUNT(*) AS n FROM last_seen").get()).toEqual({ n: 0 });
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

describe("마지막 접속 판정일(사전 생성 대상 선정용)", () => {
	const kst = (s: string) => new Date(`${s}+09:00`);
	const lastSeen = () => db.sql.prepare("SELECT judge_date FROM last_seen WHERE user_id = 'u1'").get();

	/** last_seen 에 실제로 쓴 횟수(같은 값으로 덮어써도 센다) */
	function countWrites(): () => number {
		db.sql.exec(`
			CREATE TABLE last_seen_writes (n INTEGER);
			CREATE TRIGGER last_seen_ins AFTER INSERT ON last_seen BEGIN INSERT INTO last_seen_writes VALUES (1); END;
			CREATE TRIGGER last_seen_upd AFTER UPDATE ON last_seen BEGIN INSERT INTO last_seen_writes VALUES (1); END;
		`);
		return () => (db.sql.prepare("SELECT COUNT(*) AS n FROM last_seen_writes").get() as { n: number }).n;
	}

	it("날짜가 바뀔 때만 앞으로 간다", async () => {
		await touchLastSeen(db.d1, "u1", "2026-12-23");
		await touchLastSeen(db.d1, "u1", "2026-12-24");
		await touchLastSeen(db.d1, "u1", "2026-12-22");
		expect(lastSeen()).toEqual({ judge_date: "2026-12-24" });
	});

	it("발급하면 그날 판정일을 적는다: 03:59:59 는 전날, 04:00:00 부터 그날", async () => {
		await issueSession(env(), "u1", kst("2026-12-25T03:59:59"));
		expect(lastSeen()).toEqual({ judge_date: "2026-12-24" });
		await issueSession(env(), "u1", kst("2026-12-25T04:00:00"));
		expect(lastSeen()).toEqual({ judge_date: "2026-12-25" });
	});

	it("같은 판정일에 다시 발급하면 쓰지 않는다", async () => {
		const writes = countWrites();
		await issueSession(env(), "u1", kst("2026-12-24T04:00:00"));
		await issueSession(env(), "u1", kst("2026-12-24T21:00:00"));
		await issueSession(env(), "u1", kst("2026-12-25T03:59:59"));
		expect(writes()).toBe(1);
		await issueSession(env(), "u1", kst("2026-12-25T04:00:00"));
		expect(writes()).toBe(2);
	});

	it("갱신하면 갱신한 날의 판정일로 바꾼다", async () => {
		const cookie = cookieHeader(await issueSession(env(), "u1", kst("2026-12-24T21:00:00")));
		await rotateSession(request(cookie), env(), kst("2026-12-26T04:00:00"));
		expect(lastSeen()).toEqual({ judge_date: "2026-12-26" });
	});

	it("적지 못해도 세션은 준다", async () => {
		db.sql.exec("DROP TABLE last_seen");
		const cookies = await issueSession(env(), "u1", NOW);
		expect(await getSessionUserId(request(cookieHeader(cookies)), env(), NOW)).toBe("u1");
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
