import { beforeEach, describe, expect, it, vi } from "vitest";
import { createUser, DEFAULT_DISPLAY_NAME } from "../accounts.ts";
import { createTestD1, type TestD1 } from "../ai/d1-sqlite.test-helper.ts";
import type { AppEnv } from "../env.ts";
import { getSessionUserId } from "../session.ts";
import { decryptToken } from "../token-crypto.ts";
import { handleAuth } from "./auth.ts";

const NOW = new Date(Date.UTC(2026, 11, 24, 3));
const ORIGIN = "https://neutsaeng.conoz.workers.dev";

let db: TestD1;
let writeDataPoint: ReturnType<typeof vi.fn>;

beforeEach(() => {
	db = createTestD1();
	writeDataPoint = vi.fn();
});

function env(): AppEnv {
	return {
		DB: db.d1,
		APP_ORIGIN: ORIGIN,
		SESSION_SIGNING_KEY: "test-signing-key",
		KAKAO_REST_API_KEY: "kakao-rest",
		KAKAO_CLIENT_SECRET: "kakao-secret",
		KAKAO_ADMIN_KEY: "kakao-admin",
		GOOGLE_CLIENT_ID: "google-client",
		GOOGLE_CLIENT_SECRET: "google-secret",
		PROVIDER_TOKEN_KEY: "test-token-key",
		EVENTS: { writeDataPoint },
	} as unknown as AppEnv;
}

type Route = (url: string, init?: RequestInit) => Response;

function deps(route: Route) {
	const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => route(String(input), init));
	return { fetch: fetch as unknown as typeof globalThis.fetch, now: () => NOW, calls: fetch };
}

const noFetch = () => deps(() => new Response("unexpected", { status: 500 }));

async function call(path: string, d = noFetch(), cookie?: string): Promise<Response> {
	const url = new URL(path, ORIGIN);
	const request = new Request(url, cookie ? { headers: { cookie } } : {});
	return handleAuth(request, env(), url, d);
}

function setCookies(res: Response): string[] {
	return res.headers.getSetCookie();
}

function cookieHeader(values: readonly string[]): string {
	return values
		.map((c) => c.split(";")[0]!)
		.filter((c) => !c.endsWith("="))
		.join("; ");
}

/** 로그인 시작 → state 쿠키와 콜백 주소 */
async function begin(provider: "kakao" | "google", query = "") {
	const res = await call(`/auth/${provider}${query}`);
	const location = new URL(res.headers.get("location")!);
	return { res, location, state: location.searchParams.get("state")!, cookie: cookieHeader(setCookies(res)) };
}

const kakaoOk: Route = (url) => {
	if (url === "https://kauth.kakao.com/oauth/token") return Response.json({ access_token: "kakao-token" });
	if (url === "https://kapi.kakao.com/v2/user/me") return Response.json({ id: 4242 });
	return new Response("unexpected", { status: 500 });
};

function idToken(claims: Record<string, unknown>): string {
	const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
	return `${b64({ alg: "RS256" })}.${b64(claims)}.sig`;
}

const googleClaims = { iss: "https://accounts.google.com", aud: "google-client", sub: "g-sub-1", exp: NOW.getTime() / 1000 + 3600 };

function googleRoute(claims: Record<string, unknown>, refreshToken?: string): Route {
	return (url) =>
		url === "https://oauth2.googleapis.com/token"
			? Response.json({ access_token: "google-token", id_token: idToken(claims), refresh_token: refreshToken })
			: new Response("unexpected", { status: 500 });
}

const storedToken = () =>
	(db.sql.prepare("SELECT refresh_token_enc FROM accounts").get() as { refresh_token_enc: string | null }).refresh_token_enc;

describe("로그인 시작", () => {
	it("카카오 인가 화면으로 보내고 state 쿠키를 둔다", async () => {
		const { res, location, state } = await begin("kakao");
		expect(res.status).toBe(302);
		expect(location.origin + location.pathname).toBe("https://kauth.kakao.com/oauth/authorize");
		expect(Object.fromEntries(location.searchParams)).toEqual({
			client_id: "kakao-rest",
			redirect_uri: `${ORIGIN}/auth/kakao/callback`,
			response_type: "code",
			state,
		});
		expect(setCookies(res)).toEqual([`ns_oauth=kakao.${state}; Path=/auth; Max-Age=600; HttpOnly; SameSite=Lax; Secure`]);
	});

	it("구글은 openid 범위만 요청하고 리프레시 토큰을 받는다", async () => {
		const { location } = await begin("google");
		expect(location.origin + location.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
		expect(location.searchParams.get("scope")).toBe("openid");
		expect(location.searchParams.get("access_type")).toBe("offline");
		expect(location.searchParams.get("client_id")).toBe("google-client");
	});
});

describe("카카오 콜백", () => {
	it("처음 로그인하면 기본 이름으로 가입하고 세션을 주고 목표 등록으로 보낸다", async () => {
		const { state, cookie } = await begin("kakao");
		const d = deps(kakaoOk);
		const res = await call(`/auth/kakao/callback?code=c1&state=${state}`, d, cookie);

		expect(res.status).toBe(302);
		expect(res.headers.get("location")).toBe("/goal");
		const account = db.sql.prepare("SELECT a.provider_user_id, u.display_name FROM accounts a JOIN users u ON u.id = a.user_id").all();
		expect(account).toEqual([{ provider_user_id: "4242", display_name: DEFAULT_DISPLAY_NAME }]);

		const tokenBody = new URLSearchParams(String(d.calls.mock.calls[0]![1]!.body));
		expect(Object.fromEntries(tokenBody)).toMatchObject({ code: "c1", client_secret: "kakao-secret", client_id: "kakao-rest" });
		expect(d.calls.mock.calls[1]![1]!.headers).toEqual({ authorization: "Bearer kakao-token" });

		const session = new Request(ORIGIN, { headers: { cookie: cookieHeader(setCookies(res)) } });
		const userId = (db.sql.prepare("SELECT id FROM users").get() as { id: string }).id;
		expect(await getSessionUserId(session, env(), NOW)).toBe(userId);
		expect(setCookies(res)[0]).toMatch(/^ns_oauth=; .*Max-Age=0/);
		// 로그인한 날이 마지막 접속일(사전 생성 대상 선정용). NOW 는 한국 12/24 12:00.
		expect(db.sql.prepare("SELECT user_id, judge_date FROM last_seen").all()).toEqual([{ user_id: userId, judge_date: "2026-12-24" }]);
	});

	it("이미 가입하고 목표가 있으면 같은 사용자로 홈에", async () => {
		const userId = await createUser(db.d1, "kakao", "4242", NOW);
		db.sql
			.prepare("INSERT INTO goals (user_id, text, start_date, end_date, created_at, updated_at) VALUES (?, '운동', '2026-12-22', '2026-12-31', 0, 0)")
			.run(userId);
		const { state, cookie } = await begin("kakao");
		const res = await call(`/auth/kakao/callback?code=c1&state=${state}`, deps(kakaoOk), cookie);
		expect(res.headers.get("location")).toBe("/home");
		expect(db.sql.prepare("SELECT COUNT(*) AS n FROM users").get()).toEqual({ n: 1 });
	});

	it("state 가 다르거나 쿠키가 없으면 제공자를 부르지 않고 로그인 화면으로", async () => {
		const { cookie } = await begin("kakao");
		const d = noFetch();
		expect((await call("/auth/kakao/callback?code=c1&state=other", d, cookie)).headers.get("location")).toBe("/login?error=state");
		expect((await call("/auth/kakao/callback?code=c1&state=x", d)).headers.get("location")).toBe("/login?error=state");
		expect(d.calls).not.toHaveBeenCalled();
	});

	it("다른 제공자의 state 쿠키로는 콜백을 받지 않는다", async () => {
		const { state, cookie } = await begin("google");
		const res = await call(`/auth/kakao/callback?code=c1&state=${state}`, noFetch(), cookie);
		expect(res.headers.get("location")).toBe("/login?error=state");
	});

	it("사용자가 취소하면(code 없음) cancelled", async () => {
		const { state, cookie } = await begin("kakao");
		const res = await call(`/auth/kakao/callback?error=access_denied&state=${state}`, noFetch(), cookie);
		expect(res.headers.get("location")).toBe("/login?error=cancelled");
	});

	it("제공자 오류면 가입하지 않고 provider", async () => {
		const { state, cookie } = await begin("kakao");
		const res = await call(`/auth/kakao/callback?code=c1&state=${state}`, deps(() => new Response("no", { status: 400 })), cookie);
		expect(res.headers.get("location")).toBe("/login?error=provider");
		expect(db.sql.prepare("SELECT COUNT(*) AS n FROM users").get()).toEqual({ n: 0 });
	});
});

describe("공유 페이지에서 로그인", () => {
	const SHARE_ID = "AbCdEfGhIjKlMnOpQr_-09";
	const next = (v: string) => `?next=${encodeURIComponent(v)}`;
	const signups = () =>
		writeDataPoint.mock.calls.map((c) => c[0]).filter((p) => p.indexes[0] === "share" && p.blobs[0] === "signup").length;

	async function login(query: string, cookieOverride?: (cookie: string) => string) {
		const { state, cookie } = await begin("kakao", query);
		return call(`/auth/kakao/callback?code=c1&state=${state}`, deps(kakaoOk), cookieOverride ? cookieOverride(cookie) : cookie);
	}

	it("공유 ID 를 state 쿠키 세 번째 조각에 담는다", async () => {
		const { res, state } = await begin("kakao", next(`/s/${SHARE_ID}`));
		expect(setCookies(res)).toEqual([`ns_oauth=kakao.${state}.${SHARE_ID}; Path=/auth; Max-Age=600; HttpOnly; SameSite=Lax; Secure`]);
	});

	it("목표가 없는 새 사용자도 공유 페이지로 돌아가고 가입 지표를 남긴다", async () => {
		const res = await login(next(`/s/${SHARE_ID}`));
		expect(res.headers.get("location")).toBe(`/s/${SHARE_ID}`);
		expect(signups()).toBe(1);
	});

	it("이미 가입한 사용자는 공유 페이지로 돌아가고 가입 지표는 남기지 않는다", async () => {
		const userId = await createUser(db.d1, "kakao", "4242", NOW);
		db.sql
			.prepare("INSERT INTO goals (user_id, text, start_date, end_date, created_at, updated_at) VALUES (?, '운동', '2026-12-22', '2026-12-31', 0, 0)")
			.run(userId);
		const res = await login(next(`/s/${SHARE_ID}`));
		expect(res.headers.get("location")).toBe(`/s/${SHARE_ID}`);
		expect(signups()).toBe(0);
	});

	it("외부 주소·다른 경로·형식이 다른 ID 는 무시하고 기존대로 보낸다", async () => {
		for (const value of [`https://evil.example/s/${SHARE_ID}`, `//evil.example/s/${SHARE_ID}`, "/home", "/s/short", `/s/${SHARE_ID}/x`]) {
			const { res, state } = await begin("kakao", next(value));
			expect(setCookies(res)).toEqual([`ns_oauth=kakao.${state}; Path=/auth; Max-Age=600; HttpOnly; SameSite=Lax; Secure`]);
		}
		expect((await login(next("https://evil.example"))).headers.get("location")).toBe("/goal");
		expect(signups()).toBe(0);
	});

	it("next 가 없으면 기존 동작 그대로", async () => {
		expect((await login("")).headers.get("location")).toBe("/goal");
		expect(signups()).toBe(0);
	});

	it("쿠키 조각이 네 개 이상이거나 세 번째 조각이 ID 형식이 아니면 state 오류", async () => {
		const four = await login(next(`/s/${SHARE_ID}`), (c) => `${c}.extra`);
		expect(four.headers.get("location")).toBe("/login?error=state");
		const bad = await login("", (c) => `${c}.not-an-id`);
		expect(bad.headers.get("location")).toBe("/login?error=state");
	});
});

describe("구글 콜백", () => {
	it("id_token 의 sub 로 가입한다", async () => {
		const { state, cookie } = await begin("google");
		const res = await call(`/auth/google/callback?code=c1&state=${state}`, deps(googleRoute(googleClaims)), cookie);
		expect(res.headers.get("location")).toBe("/goal");
		expect(db.sql.prepare("SELECT provider, provider_user_id FROM accounts").all()).toEqual([
			{ provider: "google", provider_user_id: "g-sub-1" },
		]);
	});

	it("리프레시 토큰을 받으면 암호화해 두고, 다음 로그인에 없으면 그대로 둔다", async () => {
		const first = await begin("google");
		await call(`/auth/google/callback?code=c1&state=${first.state}`, deps(googleRoute(googleClaims, "google-refresh")), first.cookie);
		const sealed = storedToken();
		expect(sealed).not.toContain("google-refresh");
		expect(await decryptToken("test-token-key", sealed!, "google:g-sub-1")).toBe("google-refresh");

		const again = await begin("google");
		await call(`/auth/google/callback?code=c2&state=${again.state}`, deps(googleRoute(googleClaims)), again.cookie);
		expect(storedToken()).toBe(sealed);
	});

	it("카카오는 토큰을 남기지 않는다", async () => {
		const { state, cookie } = await begin("kakao");
		await call(`/auth/kakao/callback?code=c1&state=${state}`, deps(kakaoOk), cookie);
		expect(storedToken()).toBeNull();
	});

	it.each([
		["다른 클라이언트", { aud: "someone-else" }],
		["다른 발급자", { iss: "https://evil.example" }],
		["만료", { exp: NOW.getTime() / 1000 }],
		["sub 없음", { sub: "" }],
	])("%s 이면 거부", async (_, override) => {
		const { state, cookie } = await begin("google");
		const res = await call(`/auth/google/callback?code=c1&state=${state}`, deps(googleRoute({ ...googleClaims, ...override })), cookie);
		expect(res.headers.get("location")).toBe("/login?error=provider");
		expect(db.sql.prepare("SELECT COUNT(*) AS n FROM users").get()).toEqual({ n: 0 });
	});
});

describe("createUser", () => {
	it("같은 계정이 이미 연결돼 있으면 그 사용자를 돌려주고 이번에 만든 사용자는 남기지 않는다", async () => {
		const first = await createUser(db.d1, "kakao", "4242", NOW);
		const second = await createUser(db.d1, "kakao", "4242", NOW);
		expect(second).toBe(first);
		expect(db.sql.prepare("SELECT COUNT(*) AS n FROM users").get()).toEqual({ n: 1 });
	});
});

async function post(path: string, cookie?: string, origin: string | null = ORIGIN, d = noFetch()): Promise<Response> {
	const url = new URL(path, ORIGIN);
	const headers: Record<string, string> = {};
	if (cookie) headers.cookie = cookie;
	if (origin) headers.origin = origin;
	return handleAuth(new Request(url, { method: "POST", headers }), env(), url, d);
}

/** 카카오로 처음 로그인한 세션 쿠키 */
async function loggedIn(): Promise<string> {
	const { state, cookie } = await begin("kakao");
	const res = await call(`/auth/kakao/callback?code=c1&state=${state}`, deps(kakaoOk), cookie);
	return cookieHeader(setCookies(res));
}

describe("POST /auth/refresh", () => {
	it("리프레시 토큰을 새 것으로 바꾸고 새 세션 쿠키를 준다", async () => {
		const session = await loggedIn();
		const res = await post("/auth/refresh", session);
		expect(res.status).toBe(200);
		const next = cookieHeader(setCookies(res));
		expect(next).not.toBe(session);
		expect(await getSessionUserId(new Request(ORIGIN, { headers: { cookie: next } }), env(), NOW)).not.toBeNull();
		expect((await post("/auth/refresh", session)).status).toBe(401);
	});

	it("리프레시 토큰이 없으면 401 과 함께 세션 쿠키를 지운다", async () => {
		const res = await post("/auth/refresh");
		expect(res.status).toBe(401);
		expect(setCookies(res).every((c) => c.includes("Max-Age=0"))).toBe(true);
	});

	it("갱신하면 그날 판정일을 마지막 접속일로 적는다", async () => {
		const session = await loggedIn();
		const nextDay = new Date(Date.UTC(2026, 11, 24, 19)); // 한국 12/25 04:00
		const res = await post("/auth/refresh", session, ORIGIN, { ...noFetch(), now: () => nextDay });
		expect(res.status).toBe(200);
		expect(db.sql.prepare("SELECT judge_date FROM last_seen").all()).toEqual([{ judge_date: "2026-12-25" }]);
	});

	it("다른 사이트에서 온 요청은 403", async () => {
		const session = await loggedIn();
		expect((await post("/auth/refresh", session, "https://evil.example")).status).toBe(403);
		expect(db.sql.prepare("SELECT COUNT(*) AS n FROM refresh_sessions").get()).toEqual({ n: 1 });
	});
});

describe("POST /auth/logout", () => {
	it("이 기기의 세션을 지우고 기록은 남긴다", async () => {
		const session = await loggedIn();
		const res = await post("/auth/logout", session);
		expect(res.status).toBe(200);
		expect(setCookies(res).every((c) => c.includes("Max-Age=0"))).toBe(true);
		expect(db.sql.prepare("SELECT COUNT(*) AS n FROM refresh_sessions").get()).toEqual({ n: 0 });
		expect(db.sql.prepare("SELECT COUNT(*) AS n FROM users").get()).toEqual({ n: 1 });
		expect((await post("/auth/refresh", session)).status).toBe(401);
	});

	it("세션이 없어도 성공으로 답한다", async () => {
		expect((await post("/auth/logout")).status).toBe(200);
	});
});

describe("POST /auth/withdraw", () => {
	const unlinkRoute = (status = 200): Route => (url) =>
		url === "https://kapi.kakao.com/v1/user/unlink" || url === "https://oauth2.googleapis.com/revoke"
			? new Response("{}", { status })
			: new Response("unexpected", { status: 500 });

	function addGoal() {
		const userId = (db.sql.prepare("SELECT id FROM users").get() as { id: string }).id;
		db.sql
			.prepare("INSERT INTO goals (user_id, text, start_date, end_date, created_at, updated_at) VALUES (?, '운동', '2026-12-22', '2026-12-31', 0, 0)")
			.run(userId);
	}

	const count = (table: string) => (db.sql.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

	async function googleLoggedIn(refreshToken?: string): Promise<string> {
		const { state, cookie } = await begin("google");
		const res = await call(`/auth/google/callback?code=c1&state=${state}`, deps(googleRoute(googleClaims, refreshToken)), cookie);
		return cookieHeader(setCookies(res));
	}

	it("세션이 없으면 401 이고 아무것도 지우지 않는다", async () => {
		await loggedIn();
		expect((await post("/auth/withdraw")).status).toBe(401);
		expect(count("users")).toBe(1);
	});

	it("다시 로그인하지 않고 카카오 연결을 끊고 데이터를 지운다", async () => {
		const session = await loggedIn();
		addGoal();
		const d = deps(unlinkRoute());
		const res = await post("/auth/withdraw", session, ORIGIN, d);

		expect(res.status).toBe(200);
		expect(setCookies(res).every((c) => c.includes("Max-Age=0"))).toBe(true);
		for (const table of ["users", "accounts", "goals", "refresh_sessions"]) expect(count(table)).toBe(0);
		expect(d.calls).toHaveBeenCalledTimes(1);
		const [url, init] = d.calls.mock.calls[0]!;
		expect(String(url)).toBe("https://kapi.kakao.com/v1/user/unlink");
		expect(init!.headers).toMatchObject({ authorization: "KakaoAK kakao-admin" });
		expect(Object.fromEntries(new URLSearchParams(String(init!.body)))).toEqual({ target_id_type: "user_id", target_id: "4242" });
	});

	it("구글은 저장해 둔 리프레시 토큰을 폐기한다", async () => {
		const session = await googleLoggedIn("google-refresh");
		const d = deps(unlinkRoute());
		const res = await post("/auth/withdraw", session, ORIGIN, d);

		expect(res.status).toBe(200);
		expect(count("users")).toBe(0);
		const [url, init] = d.calls.mock.calls[0]!;
		expect(String(url)).toBe("https://oauth2.googleapis.com/revoke");
		expect(String(init!.body)).toBe("token=google-refresh");
	});

	it("구글 토큰이 없으면 폐기하지 못해도 데이터는 지운다", async () => {
		const session = await googleLoggedIn();
		const d = deps(unlinkRoute());
		expect((await post("/auth/withdraw", session, ORIGIN, d)).status).toBe(200);
		expect(d.calls).not.toHaveBeenCalled();
		expect(count("users")).toBe(0);
	});

	it("연결 해제가 실패해도 데이터는 지운다", async () => {
		const session = await loggedIn();
		expect((await post("/auth/withdraw", session, ORIGIN, deps(unlinkRoute(500)))).status).toBe(200);
		expect(count("users")).toBe(0);
	});

	it("다른 사이트에서 온 요청은 403 이고 지우지 않는다", async () => {
		const session = await loggedIn();
		expect((await post("/auth/withdraw", session, "https://evil.example")).status).toBe(403);
		expect(count("users")).toBe(1);
	});
});
