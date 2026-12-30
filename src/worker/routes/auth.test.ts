import { beforeEach, describe, expect, it, vi } from "vitest";
import { createUser } from "../accounts.ts";
import { createTestD1, type TestD1 } from "../ai/d1-sqlite.test-helper.ts";
import type { AppEnv } from "../env.ts";
import { getSessionUserId } from "../session.ts";
import { decryptToken } from "../token-crypto.ts";
import { handleAuth } from "./auth.ts";

// 정식 출시(12/26 04:00) 뒤. 출시 전 가입 제한은 "베타 초대" 에서 따로 본다.
const NOW = new Date(Date.UTC(2026, 11, 27, 3));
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
		BETA_INVITE_CODE: "beta-code-123",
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

/** 로그인 콜백까지. 처음 보는 계정이면 가입 쿠키를 받는다. 구글이 동의 화면으로 다시 보내면 그 왕복도 거친다. */
async function callback(provider: "kakao" | "google" = "kakao", route: Route = kakaoOk, query = "") {
	const { state, cookie } = await begin(provider, query);
	const res = await call(`/auth/${provider}/callback?code=c1&state=${state}`, deps(route), cookie);
	const location = new URL(res.headers.get("location")!, ORIGIN);
	if (location.origin !== "https://accounts.google.com") return res;
	const again = location.searchParams.get("state")!;
	return call(`/auth/google/callback?code=c2&state=${again}`, deps(route), cookieHeader(setCookies(res)));
}

const AGREED = { agreePrivacy: true, agreeTransfer: true };
const joinBody = { displayName: "민지", over14: true, ...AGREED };

/** 콜백 → 가입 */
async function signUp(provider: "kakao" | "google" = "kakao", route: Route = kakaoOk, query = "") {
	const res = await callback(provider, route, query);
	return post("/auth/join", cookieHeader(setCookies(res)), ORIGIN, noFetch(), joinBody);
}

const userCount = () => (db.sql.prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number }).n;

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
	it("처음 보는 계정이면 사용자를 만들지 않고 가입 쿠키를 주고 가입 화면으로", async () => {
		const { state, cookie } = await begin("kakao");
		const d = deps(kakaoOk);
		const res = await call(`/auth/kakao/callback?code=c1&state=${state}`, d, cookie);

		expect(res.status).toBe(302);
		expect(res.headers.get("location")).toBe("/join");
		expect(userCount()).toBe(0);
		expect(db.sql.prepare("SELECT COUNT(*) AS n FROM refresh_sessions").get()).toEqual({ n: 0 });
		const [cleared, joinCookie, ...rest] = setCookies(res);
		expect(cleared).toMatch(/^ns_oauth=; .*Max-Age=0/);
		expect(joinCookie).toMatch(/^ns_join=[\w-]+\.\d+\.[\w-]+; Path=\/auth; Max-Age=900; HttpOnly; SameSite=Lax; Secure$/);
		expect(rest).toEqual([]);

		const tokenBody = new URLSearchParams(String(d.calls.mock.calls[0]![1]!.body));
		expect(Object.fromEntries(tokenBody)).toMatchObject({ code: "c1", client_secret: "kakao-secret", client_id: "kakao-rest" });
		expect(d.calls.mock.calls[1]![1]!.headers).toEqual({ authorization: "Bearer kakao-token" });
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

	it("처음 보는 계정은 가입한 뒤 공유 페이지로 돌아가고 가입 지표를 남긴다", async () => {
		const res = await login(next(`/s/${SHARE_ID}`));
		expect(res.headers.get("location")).toBe("/join");
		expect(signups()).toBe(0);
		const joined = await post("/auth/join", cookieHeader(setCookies(res)), ORIGIN, noFetch(), joinBody);
		expect(await joined.json()).toEqual({ ok: true, next: `/s/${SHARE_ID}` });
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
		const res = await login(next("https://evil.example"));
		const joined = await post("/auth/join", cookieHeader(setCookies(res)), ORIGIN, noFetch(), joinBody);
		expect(await joined.json()).toEqual({ ok: true, next: "/goal" });
		expect(signups()).toBe(0);
	});

	it("next 가 없으면 가입 뒤 목표 등록으로", async () => {
		const joined = await signUp();
		expect(await joined.json()).toEqual({ ok: true, next: "/goal" });
		expect(signups()).toBe(0);
	});

	it("동의 표시가 붙은 쿠키도 읽고, 표시 자리가 틀리면 state 오류", async () => {
		expect((await login("", (c) => `${c}.consent`)).headers.get("location")).toBe("/join");
		const withMark = await login(next(`/s/${SHARE_ID}`), (c) => `${c}.consent`);
		expect(withMark.headers.get("location")).toBe("/join");
		const joined = await post("/auth/join", cookieHeader(setCookies(withMark)), ORIGIN, noFetch(), joinBody);
		expect(await joined.json()).toEqual({ ok: true, next: `/s/${SHARE_ID}` });
		expect((await login(next(`/s/${SHARE_ID}`), (c) => `${c}.consent.consent`)).headers.get("location")).toBe("/login?error=state");
		const swapped = await login("", (c) => `${c}.consent.${SHARE_ID}`);
		expect(swapped.headers.get("location")).toBe("/login?error=state");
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
		const res = await signUp("google", googleRoute(googleClaims));
		expect(res.status).toBe(200);
		expect(db.sql.prepare("SELECT provider, provider_user_id FROM accounts").all()).toEqual([
			{ provider: "google", provider_user_id: "g-sub-1" },
		]);
	});

	it("리프레시 토큰을 받으면 암호화해 두고, 다음 로그인에 없으면 그대로 둔다", async () => {
		await signUp("google", googleRoute(googleClaims, "google-refresh"));
		const sealed = storedToken();
		expect(sealed).not.toContain("google-refresh");
		expect(await decryptToken("test-token-key", sealed!, "google:g-sub-1")).toBe("google-refresh");

		const again = await begin("google");
		await call(`/auth/google/callback?code=c2&state=${again.state}`, deps(googleRoute(googleClaims)), again.cookie);
		expect(storedToken()).toBe(sealed);
	});

	describe("처음 보는 계정인데 리프레시 토큰이 없으면(전에 동의만 하고 가입을 안 마침)", () => {
		const SHARE_ID = "AbCdEfGhIjKlMnOpQr_-09";

		async function firstCallback(query = "") {
			const { state, cookie } = await begin("google", query);
			return call(`/auth/google/callback?code=c1&state=${state}`, deps(googleRoute(googleClaims)), cookie);
		}

		it("동의 화면으로 한 번 더 보내고 공유 ID 를 유지한다", async () => {
			const res = await firstCallback(`?next=${encodeURIComponent(`/s/${SHARE_ID}`)}`);
			const location = new URL(res.headers.get("location")!);
			expect(`${location.origin}${location.pathname}`).toBe("https://accounts.google.com/o/oauth2/v2/auth");
			expect(location.searchParams.get("prompt")).toBe("consent");
			expect(location.searchParams.get("access_type")).toBe("offline");
			const state = location.searchParams.get("state")!;
			expect(setCookies(res)).toEqual([`ns_oauth=google.${state}.${SHARE_ID}.consent; Path=/auth; Max-Age=600; HttpOnly; SameSite=Lax; Secure`]);
			expect(userCount()).toBe(0);
		});

		it("다시 동의했는데도 토큰이 없으면 토큰 없이 가입 화면으로", async () => {
			const res = await firstCallback(`?next=${encodeURIComponent(`/s/${SHARE_ID}`)}`);
			const again = new URL(res.headers.get("location")!).searchParams.get("state")!;
			const second = await call(`/auth/google/callback?code=c2&state=${again}`, deps(googleRoute(googleClaims)), cookieHeader(setCookies(res)));
			expect(second.headers.get("location")).toBe("/join");
			const joined = await post("/auth/join", cookieHeader(setCookies(second)), ORIGIN, noFetch(), joinBody);
			expect(await joined.json()).toEqual({ ok: true, next: `/s/${SHARE_ID}` });
			expect(storedToken()).toBeNull();
		});

		it("다시 동의해서 토큰이 오면 그 토큰으로 가입한다", async () => {
			const res = await firstCallback();
			const again = new URL(res.headers.get("location")!).searchParams.get("state")!;
			const second = await call(
				`/auth/google/callback?code=c2&state=${again}`,
				deps(googleRoute(googleClaims, "google-refresh")),
				cookieHeader(setCookies(res)),
			);
			await post("/auth/join", cookieHeader(setCookies(second)), ORIGIN, noFetch(), joinBody);
			expect(await decryptToken("test-token-key", storedToken()!, "google:g-sub-1")).toBe("google-refresh");
		});

		it("처음 동의해 토큰이 있으면 바로 가입 화면으로", async () => {
			const { state, cookie } = await begin("google");
			const res = await call(`/auth/google/callback?code=c1&state=${state}`, deps(googleRoute(googleClaims, "google-refresh")), cookie);
			expect(res.headers.get("location")).toBe("/join");
		});

		it("이미 가입한 구글 계정은 토큰이 없어도 다시 보내지 않고 로그인한다", async () => {
			await createUser(db.d1, "google", "g-sub-1", NOW);
			const res = await firstCallback();
			expect(res.headers.get("location")).toBe("/goal");
			expect(setCookies(res).some((c) => c.startsWith("ns_at="))).toBe(true);
		});
	});

	it("카카오는 토큰을 남기지 않는다", async () => {
		await signUp();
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

async function post(path: string, cookie?: string, origin: string | null = ORIGIN, d = noFetch(), body?: unknown): Promise<Response> {
	const url = new URL(path, ORIGIN);
	const headers: Record<string, string> = {};
	if (cookie) headers.cookie = cookie;
	if (origin) headers.origin = origin;
	const init: RequestInit = { method: "POST", headers };
	if (body !== undefined) init.body = JSON.stringify(body);
	return handleAuth(new Request(url, init), env(), url, d);
}

/** 카카오로 처음 가입한 세션 쿠키 */
async function loggedIn(): Promise<string> {
	return cookieHeader(setCookies(await signUp()));
}

describe("POST /auth/join", () => {
	const joinCookieOf = async (query = "") => cookieHeader(setCookies(await callback("kakao", kakaoOk, query)));
	const join = (cookie: string | undefined, body: unknown = joinBody, d = noFetch(), origin: string | null = ORIGIN) =>
		post("/auth/join", cookie, origin, d, body);

	it("이름으로 사용자를 만들고 세션을 주고 가입 쿠키를 지운다", async () => {
		const res = await join(await joinCookieOf(), { displayName: "  민지  짱 ", over14: true, ...AGREED });

		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ ok: true, next: "/goal" });
		const account = db.sql.prepare("SELECT a.provider_user_id, u.id, u.display_name FROM accounts a JOIN users u ON u.id = a.user_id").all() as {
			id: string;
		}[];
		expect(account).toEqual([{ provider_user_id: "4242", id: account[0]!.id, display_name: "민지 짱" }]);
		const [cleared, ...sessionCookies] = setCookies(res);
		expect(cleared).toBe("ns_join=; Path=/auth; Max-Age=0; HttpOnly; SameSite=Lax; Secure");
		const session = new Request(ORIGIN, { headers: { cookie: cookieHeader(sessionCookies) } });
		expect(await getSessionUserId(session, env(), NOW)).toBe(account[0]!.id);
		// 가입한 날이 마지막 접속일(사전 생성 대상 선정용). NOW 는 한국 12/27 12:00.
		expect(db.sql.prepare("SELECT user_id, judge_date FROM last_seen").all()).toEqual([{ user_id: account[0]!.id, judge_date: "2026-12-27" }]);
	});

	it.each([
		["빈 이름", { displayName: "  ", over14: true, ...AGREED }, "bad_name"],
		["11자", { displayName: "가".repeat(11), over14: true, ...AGREED }, "bad_name"],
		["이름 없음", { over14: true, ...AGREED }, "bad_name"],
		["욕", { displayName: "지랄하네", over14: true, ...AGREED }, "blocked_name"],
		["14세 확인 없음", { displayName: "민지", ...AGREED }, "age_not_confirmed"],
		["14세 확인이 true 가 아님", { displayName: "민지", over14: "true", ...AGREED }, "age_not_confirmed"],
		["동의 없음", { displayName: "민지", over14: true }, "consent_required"],
		["수집·이용 동의 없음", { displayName: "민지", over14: true, agreeTransfer: true }, "consent_required"],
		["국외 이전 동의 없음", { displayName: "민지", over14: true, agreePrivacy: true }, "consent_required"],
		["동의가 true 가 아님", { displayName: "민지", over14: true, agreePrivacy: "true", agreeTransfer: 1 }, "consent_required"],
	])("%s 이면 400 이고 만들지 않는다", async (_, body, error) => {
		const res = await join(await joinCookieOf(), body);
		expect(res.status).toBe(400);
		expect(await res.json()).toEqual({ ok: false, error });
		expect(userCount()).toBe(0);
		expect(setCookies(res)).toEqual([]);
	});

	it("가입 쿠키가 없거나 위조했거나 만료면 401 join_expired 이고 쿠키를 지운다", async () => {
		const cookie = await joinCookieOf();
		const value = cookie.slice("ns_join=".length);
		const [payload, exp, sig] = value.split(".") as [string, string, string];
		const forged = Buffer.from(JSON.stringify({ provider: "kakao", providerUserId: "9999", shareId: null, refreshTokenEnc: null })).toString("base64url");
		const session = cookieHeader(setCookies(await signUp())).match(/ns_at=([^;]+)/)![1]!;
		const later = { ...noFetch(), now: () => new Date(NOW.getTime() + 15 * 60 * 1000) };

		for (const [c, d] of [
			[undefined, noFetch()],
			[`ns_join=${forged}.${exp}.${sig}`, noFetch()],
			[`ns_join=${payload}.${Number(exp) + 1}.${sig}`, noFetch()],
			// 액세스 토큰은 서명이 맞아도 가입 쿠키로 받지 않는다.
			[`ns_join=${session}`, noFetch()],
			[cookie, later],
		] as const) {
			const res = await join(c, joinBody, d);
			expect(res.status).toBe(401);
			expect(await res.json()).toEqual({ ok: false, error: "join_expired" });
			expect(setCookies(res)).toEqual(["ns_join=; Path=/auth; Max-Age=0; HttpOnly; SameSite=Lax; Secure"]);
		}
		expect(userCount()).toBe(1);
	});

	it("같은 가입 쿠키로 동시에 보내도 사용자는 하나이고 둘 다 그 사용자로 로그인한다", async () => {
		const cookie = await joinCookieOf();
		const [a, b] = await Promise.all([join(cookie), join(cookie, { displayName: "다른이름", over14: true, ...AGREED })]);
		expect([a.status, b.status]).toEqual([200, 200]);
		expect(userCount()).toBe(1);
		const userId = (db.sql.prepare("SELECT id FROM users").get() as { id: string }).id;
		for (const res of [a, b]) {
			const session = new Request(ORIGIN, { headers: { cookie: cookieHeader(setCookies(res)) } });
			expect(await getSessionUserId(session, env(), NOW)).toBe(userId);
		}
	});

	it("그 사이 다른 탭에서 가입했으면 새로 만들지 않고 이름도 바꾸지 않는다", async () => {
		const cookie = await joinCookieOf();
		await join(await joinCookieOf());
		const res = await join(cookie, { displayName: "다른이름", over14: true, ...AGREED });
		expect(res.status).toBe(200);
		expect(db.sql.prepare("SELECT display_name FROM users").all()).toEqual([{ display_name: "민지" }]);
	});

	it("구글 리프레시 토큰은 가입 쿠키에 암호화한 채로 담았다가 저장한다", async () => {
		const res = await callback("google", googleRoute(googleClaims, "google-refresh"));
		const cookie = cookieHeader(setCookies(res));
		const payload = Buffer.from(cookie.slice("ns_join=".length).split(".")[0]!, "base64url").toString();
		expect(payload).not.toContain("google-refresh");
		await join(cookie);
		expect(await decryptToken("test-token-key", storedToken()!, "google:g-sub-1")).toBe("google-refresh");
	});

	it("다른 사이트에서 온 요청은 403 이고 만들지 않는다", async () => {
		const res = await join(await joinCookieOf(), joinBody, noFetch(), "https://evil.example");
		expect(res.status).toBe(403);
		expect(userCount()).toBe(0);
	});
});

describe("베타 초대(정식 출시 전)", () => {
	const BEFORE = new Date(Date.UTC(2026, 11, 23, 3)); // 한국 12/23 12:00
	const OPEN_MS = Date.UTC(2026, 11, 25, 19); // 한국 12/26 04:00
	const at = (when: Date, route: Route = kakaoOk) => ({ ...deps(route), now: () => when });
	const SHARE_ID = "AbCdEfGhIjKlMnOpQr_-09";

	async function invite(code: string, when = BEFORE) {
		return call(`/auth/beta?code=${encodeURIComponent(code)}`, at(when));
	}

	/** 로그인 시작 → 콜백(extraCookie 를 같이 싣는다) */
	async function callbackAt(when: Date, extraCookie = "", query = "") {
		const { state, cookie } = await begin("kakao", query);
		const header = [cookie, extraCookie].filter(Boolean).join("; ");
		return call(`/auth/kakao/callback?code=c1&state=${state}`, at(when), header);
	}

	const betaCookieOf = async () => cookieHeader(setCookies(await invite("beta-code-123")));

	it("코드가 맞으면 출시 시각까지 가는 초대 쿠키를 심고 로그인 화면으로", async () => {
		const res = await invite("beta-code-123");
		expect(res.status).toBe(302);
		expect(res.headers.get("location")).toBe("/login?invite=ok");
		const [cookie] = setCookies(res);
		expect(cookie).toMatch(new RegExp(`^ns_beta=${OPEN_MS}\\.[\\w-]+; Path=/auth; Max-Age=${(OPEN_MS - BEFORE.getTime()) / 1000}; HttpOnly; SameSite=Lax; Secure$`));
	});

	it("코드가 틀리거나 없으면 쿠키 없이 invite 오류", async () => {
		for (const path of ["/auth/beta?code=wrong", "/auth/beta?code=beta-code-12", "/auth/beta"]) {
			const res = await call(path, at(BEFORE));
			expect(res.headers.get("location")).toBe("/login?error=invite");
			expect(setCookies(res)).toEqual([]);
		}
	});

	it("등록한 코드가 0 이면 0 으로도 초대받지 못한다", async () => {
		const url = new URL("/auth/beta?code=0", ORIGIN);
		const res = await handleAuth(new Request(url), { ...env(), BETA_INVITE_CODE: "0" }, url, at(BEFORE));
		expect(res.headers.get("location")).toBe("/login?error=invite");
	});

	it("출시 뒤에는 코드를 보지 않고 로그인 화면으로만", async () => {
		const res = await invite("wrong", NOW);
		expect(res.headers.get("location")).toBe("/login");
		expect(setCookies(res)).toEqual([]);
	});

	it("초대 없이 처음 보는 계정은 가입 화면 대신 not_open 으로 돌려보내고 만들지 않는다", async () => {
		const res = await callbackAt(BEFORE);
		expect(res.headers.get("location")).toBe("/login?error=not_open");
		expect(setCookies(res).some((c) => c.startsWith("ns_join=") && !c.includes("Max-Age=0"))).toBe(false);
		expect(userCount()).toBe(0);
	});

	it("한국 12/26 03:59:59 까지 막고 04:00 부터 받는다", async () => {
		expect((await callbackAt(new Date(OPEN_MS - 1000))).headers.get("location")).toBe("/login?error=not_open");
		expect((await callbackAt(new Date(OPEN_MS))).headers.get("location")).toBe("/join");
	});

	it("초대 쿠키가 있으면 가입할 수 있다", async () => {
		const beta = await betaCookieOf();
		const res = await callbackAt(BEFORE, beta);
		expect(res.headers.get("location")).toBe("/join");
		const joinCookie = cookieHeader(setCookies(res));
		const joined = await post("/auth/join", `${joinCookie}; ${beta}`, ORIGIN, at(BEFORE), joinBody);
		expect(await joined.json()).toEqual({ ok: true, next: "/goal" });
		expect(userCount()).toBe(1);
	});

	it("가입 요청에 초대 쿠키가 없으면 403 not_open 이고 가입 쿠키를 지운다", async () => {
		const res = await callbackAt(BEFORE, await betaCookieOf());
		const joined = await post("/auth/join", cookieHeader(setCookies(res)), ORIGIN, at(BEFORE), joinBody);
		expect(joined.status).toBe(403);
		expect(await joined.json()).toEqual({ ok: false, error: "not_open" });
		expect(setCookies(joined)).toEqual([expect.stringMatching(/^ns_join=; .*Max-Age=0/)]);
		expect(userCount()).toBe(0);
	});

	it("위조했거나 만료된 초대 쿠키로는 가입하지 못한다", async () => {
		const beta = await betaCookieOf();
		const [exp, sig] = beta.slice("ns_beta=".length).split(".") as [string, string];
		for (const bad of [`ns_beta=${Number(exp) + 1000}.${sig}`, `ns_beta=${exp}.${sig}x`, `ns_beta=${exp}`]) {
			expect((await callbackAt(BEFORE, bad)).headers.get("location")).toBe("/login?error=not_open");
		}
		// 출시 시각이 지난 쿠키는 의미가 없지만 그때는 누구나 가입한다.
		expect((await callbackAt(new Date(OPEN_MS), beta)).headers.get("location")).toBe("/join");
	});

	it("이미 가입한 사람은 초대 없이도 로그인한다", async () => {
		await createUser(db.d1, "kakao", "4242", BEFORE);
		const res = await callbackAt(BEFORE);
		expect(res.headers.get("location")).toBe("/goal");
		expect(setCookies(res).some((c) => c.startsWith("ns_at="))).toBe(true);
	});

	it("실제 있는 공유 링크로 들어온 친구는 초대 없이 가입한다", async () => {
		const owner = await createUser(db.d1, "google", "owner", BEFORE);
		db.sql.prepare("INSERT INTO share_links (id, user_id, created_at) VALUES (?, ?, 0)").run(SHARE_ID, owner);
		const res = await callbackAt(BEFORE, "", `?next=${encodeURIComponent(`/s/${SHARE_ID}`)}`);
		expect(res.headers.get("location")).toBe("/join");
		const joined = await post("/auth/join", cookieHeader(setCookies(res)), ORIGIN, at(BEFORE), joinBody);
		expect(await joined.json()).toEqual({ ok: true, next: `/s/${SHARE_ID}` });
	});

	it("없는 공유 링크 ID 로는 가입하지 못한다", async () => {
		const res = await callbackAt(BEFORE, "", `?next=${encodeURIComponent(`/s/${SHARE_ID}`)}`);
		expect(res.headers.get("location")).toBe("/login?error=not_open");
	});
});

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
		const nextDay = new Date(Date.UTC(2026, 11, 27, 19)); // 한국 12/28 04:00
		const res = await post("/auth/refresh", session, ORIGIN, { ...noFetch(), now: () => nextDay });
		expect(res.status).toBe(200);
		expect(db.sql.prepare("SELECT judge_date FROM last_seen").all()).toEqual([{ judge_date: "2026-12-28" }]);
	});

	it("다른 사이트에서 온 요청은 403", async () => {
		const session = await loggedIn();
		expect((await post("/auth/refresh", session, "https://evil.example")).status).toBe(403);
		expect(db.sql.prepare("SELECT COUNT(*) AS n FROM refresh_sessions").get()).toEqual({ n: 1 });
	});
});

describe("POST /auth/entry", () => {
	const enter = (cookie: string, body: Record<string, unknown> = { home: true }, d = noFetch(), origin = ORIGIN) =>
		post("/auth/entry", cookie, origin, d, body);
	const only = (cookie: string, name: string) => cookie.split("; ").filter((c) => c.startsWith(`${name}=`)).join("");
	const sessions = () => db.sql.prepare("SELECT COUNT(*) AS n FROM refresh_sessions").get();

	it("세션이 살아 있으면 갱신하지 않고 계정과 홈 데이터를 준다", async () => {
		const session = await loggedIn();
		const res = await enter(session);
		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({ ok: true, refreshed: false, user: { provider: "kakao" }, home: { goal: null } });
		expect(setCookies(res)).toEqual([]);
	});

	it("액세스 토큰이 없으면 갱신하고, 새 쿠키로 계속 쓸 수 있다", async () => {
		const session = await loggedIn();
		const res = await enter(only(session, "ns_rt"));
		expect(await res.json()).toMatchObject({ ok: true, refreshed: true, user: { provider: "kakao" }, home: { goal: null } });
		const next = cookieHeader(setCookies(res));
		expect(await getSessionUserId(new Request(ORIGIN, { headers: { cookie: next } }), env(), NOW)).not.toBeNull();
		expect(sessions()).toEqual({ n: 1 });
		// 쓴 리프레시 토큰은 다시 쓸 수 없다
		expect((await enter(only(session, "ns_rt"))).status).toBe(401);
	});

	it("홈이 필요 없으면 홈 데이터는 빼고 준다", async () => {
		const res = await enter(await loggedIn(), { home: false });
		expect(await res.json()).toMatchObject({ ok: true, home: null });
	});

	it("로그인 안 했거나 탈퇴했으면 401 과 함께 세션 쿠키를 지운다", async () => {
		const session = await loggedIn();
		db.sql.prepare("DELETE FROM users").run();
		for (const cookie of ["", only(session, "ns_at"), session]) {
			const res = await enter(cookie);
			expect(res.status).toBe(401);
			expect(setCookies(res).every((c) => c.includes("Max-Age=0"))).toBe(true);
		}
	});

	it("갱신한 뒤 데이터를 못 읽어도 새 세션 쿠키는 준다", async () => {
		const session = await loggedIn();
		db.sql.exec("ALTER TABLE goals RENAME TO goals_broken");
		const res = await enter(only(session, "ns_rt"));
		expect(res.status).toBe(500);
		const next = cookieHeader(setCookies(res));
		expect(await getSessionUserId(new Request(ORIGIN, { headers: { cookie: next } }), env(), NOW)).not.toBeNull();
	});

	it("다른 사이트에서 온 요청은 403", async () => {
		const session = await loggedIn();
		expect((await enter(session, { home: true }, noFetch(), "https://evil.example")).status).toBe(403);
		expect(sessions()).toEqual({ n: 1 });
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
		return cookieHeader(setCookies(await signUp("google", googleRoute(googleClaims, refreshToken))));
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
