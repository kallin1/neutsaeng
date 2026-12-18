import { beforeEach, describe, expect, it, vi } from "vitest";
import { createUser, DEFAULT_DISPLAY_NAME } from "../accounts.ts";
import { createTestD1, type TestD1 } from "../ai/d1-sqlite.test-helper.ts";
import type { AppEnv } from "../env.ts";
import { getSessionUserId } from "../session.ts";
import { handleAuth } from "./auth.ts";

const NOW = new Date(Date.UTC(2026, 11, 24, 3));
const ORIGIN = "https://neutsaeng.conoz.workers.dev";

let db: TestD1;

beforeEach(() => {
	db = createTestD1();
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
async function begin(provider: "kakao" | "google") {
	const res = await call(`/auth/${provider}`);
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

function googleRoute(claims: Record<string, unknown>): Route {
	return (url) =>
		url === "https://oauth2.googleapis.com/token"
			? Response.json({ access_token: "google-token", id_token: idToken(claims) })
			: new Response("unexpected", { status: 500 });
}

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

	it("구글은 openid 범위만 요청한다", async () => {
		const { location } = await begin("google");
		expect(location.origin + location.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
		expect(location.searchParams.get("scope")).toBe("openid");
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

describe("구글 콜백", () => {
	it("id_token 의 sub 로 가입한다", async () => {
		const { state, cookie } = await begin("google");
		const res = await call(`/auth/google/callback?code=c1&state=${state}`, deps(googleRoute(googleClaims)), cookie);
		expect(res.headers.get("location")).toBe("/goal");
		expect(db.sql.prepare("SELECT provider, provider_user_id FROM accounts").all()).toEqual([
			{ provider: "google", provider_user_id: "g-sub-1" },
		]);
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

async function post(path: string, cookie?: string, origin: string | null = ORIGIN): Promise<Response> {
	const url = new URL(path, ORIGIN);
	const headers: Record<string, string> = {};
	if (cookie) headers.cookie = cookie;
	if (origin) headers.origin = origin;
	return handleAuth(new Request(url, { method: "POST", headers }), env(), url, noFetch());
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
