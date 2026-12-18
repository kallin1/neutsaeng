import { createUser, findAccount } from "../accounts.ts";
import type { AppEnv } from "../env.ts";
import { json, notFound, redirect } from "../http.ts";
import {
	authorizeUrl,
	clearOAuthCookie,
	exchangeCode,
	newState,
	oauthCookie,
	readOAuthCookie,
	type OAuthDeps,
	type Provider,
} from "../oauth.ts";
import { clearSessionCookies, issueSession, revokeSession, rotateSession } from "../session.ts";

const defaultDeps: OAuthDeps = { fetch: (input, init) => fetch(input, init), now: () => new Date() };

/** /auth/* */
export async function handleAuth(request: Request, env: AppEnv, url: URL, deps: OAuthDeps = defaultDeps): Promise<Response> {
	const login = /^\/auth\/(kakao|google)(\/callback)?$/.exec(url.pathname);
	if (login && request.method === "GET") {
		const provider = login[1] as Provider;
		return login[2] ? handleCallback(request, env, url, provider, deps) : startLogin(env, provider);
	}

	if (request.method === "POST" && (url.pathname === "/auth/refresh" || url.pathname === "/auth/logout")) {
		if (!isSameOrigin(request, env)) return json({ ok: false, error: "forbidden" }, { status: 403 });
		return url.pathname === "/auth/refresh" ? refresh(request, env, deps) : logout(request, env);
	}

	// TODO: 가입 확인 — 만 14세 이상, 약관·개인정보 동의(AI 문구용 데이터가 OpenAI(국외)로 전송됨 고지)
	// TODO: POST /auth/withdraw                        탈퇴 — users 삭제(CASCADE: 목표·기록·베팅·카드), 소셜 연결 해제
	return notFound();
}

/**
 * 다른 사이트에서 보낸 요청을 막는다. SameSite=Lax 쿠키가 이미 다른 사이트의 POST 에는 실리지 않지만 한 번 더 확인한다.
 * Origin 이 없는 요청(브라우저 밖)은 쿠키도 없으므로 통과시킨다.
 */
function isSameOrigin(request: Request, env: AppEnv): boolean {
	const origin = request.headers.get("origin");
	return origin === null || origin === env.APP_ORIGIN;
}

/** 액세스 토큰이 만료돼 API 가 401 을 주면 웹이 부른다. */
async function refresh(request: Request, env: AppEnv, deps: OAuthDeps): Promise<Response> {
	const rotated = await rotateSession(request, env, deps.now());
	if (!rotated) return withCookies(json({ ok: false, error: "unauthorized" }, { status: 401 }), clearSessionCookies(env));
	return withCookies(json({ ok: true }), rotated.cookies);
}

/** 이 기기의 세션만 지운다. 기록은 그대로. */
async function logout(request: Request, env: AppEnv): Promise<Response> {
	await revokeSession(request, env);
	return withCookies(json({ ok: true }), clearSessionCookies(env));
}

function withCookies(res: Response, setCookies: readonly string[]): Response {
	for (const c of setCookies) res.headers.append("set-cookie", c);
	return res;
}

/** 제공자 인가 화면으로 보낸다. 인앱 브라우저에서 구글을 외부 브라우저로 넘기는 건 웹이 버튼을 누를 때 한다. */
function startLogin(env: AppEnv, provider: Provider): Response {
	const state = newState();
	return redirect(authorizeUrl(env, provider, state), [oauthCookie(env, provider, state)]);
}

async function handleCallback(
	request: Request,
	env: AppEnv,
	url: URL,
	provider: Provider,
	deps: OAuthDeps,
): Promise<Response> {
	const saved = readOAuthCookie(request);
	const cleared = clearOAuthCookie(env);
	const fail = (error: string) => redirect(`/login?error=${error}`, [cleared]);

	const state = url.searchParams.get("state");
	if (!saved || saved.provider !== provider || !state || state !== saved.state) return fail("state");
	// 사용자가 제공자 화면에서 취소하면 code 없이 error 만 온다.
	const code = url.searchParams.get("code");
	if (!code) return fail("cancelled");

	const identity = await exchangeCode(env, provider, code, deps);
	if (!identity) return fail("provider");

	try {
		const now = deps.now();
		const found = await findAccount(env.DB, provider, identity.providerUserId);
		const userId = found?.userId ?? (await createUser(env.DB, provider, identity.providerUserId, now));
		const cookies = await issueSession(env, userId, now);
		return redirect(found?.hasGoal ? "/home" : "/goal", [cleared, ...cookies]);
	} catch (e) {
		console.log(JSON.stringify({ event: "auth.login_failed", provider, error: e instanceof Error ? e.message : "unknown" }));
		return fail("server");
	}
}
