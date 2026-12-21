import { createUser, findAccount, saveGoogleRefreshToken, tokenContext } from "../accounts.ts";
import type { AppEnv } from "../env.ts";
import { shareIdFromNext } from "../../shared/share.ts";
import { json, notFound, redirect } from "../http.ts";
import { recordShare } from "../metrics.ts";
import {
	authorizeUrl,
	clearOAuthCookie,
	exchangeCode,
	newState,
	oauthCookie,
	readOAuthCookie,
	revokeGoogle,
	unlinkKakao,
	type OAuthDeps,
	type Provider,
	type ProviderIdentity,
} from "../oauth.ts";
import { clearSessionCookies, issueSession, readSessionUserId, revokeSession, rotateSession } from "../session.ts";
import { decryptToken } from "../token-crypto.ts";

const defaultDeps: OAuthDeps = { fetch: (input, init) => fetch(input, init), now: () => new Date() };

/** /auth/* */
export async function handleAuth(request: Request, env: AppEnv, url: URL, deps: OAuthDeps = defaultDeps): Promise<Response> {
	const login = /^\/auth\/(kakao|google)(\/callback)?$/.exec(url.pathname);
	if (login && request.method === "GET") {
		const provider = login[1] as Provider;
		return login[2] ? handleCallback(request, env, url, provider, deps) : startLogin(env, provider, url);
	}

	const post = request.method === "POST" ? url.pathname : null;
	if (post === "/auth/refresh" || post === "/auth/logout" || post === "/auth/withdraw") {
		if (!isSameOrigin(request, env)) return json({ ok: false, error: "forbidden" }, { status: 403 });
		if (post === "/auth/refresh") return refresh(request, env, deps);
		if (post === "/auth/logout") return logout(request, env);
		return withdraw(request, env, deps);
	}

	// TODO: 가입 확인 — 만 14세 이상, 약관·개인정보 동의(AI 문구용 데이터가 OpenAI(국외)로 전송됨 고지)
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

/**
 * 제공자 인가 화면으로 보낸다. 인앱 브라우저에서 구글을 외부 브라우저로 넘기는 건 웹이 버튼을 누를 때 한다.
 * ?next=/s/<공유 ID> 가 있으면 공유 ID 를 state 쿠키에 같이 담아 로그인 뒤 그 공유 페이지로 돌려보낸다. 다른 값은 무시한다.
 */
function startLogin(env: AppEnv, provider: Provider, url: URL): Response {
	const state = newState();
	const shareId = shareIdFromNext(url.searchParams.get("next"));
	return redirect(authorizeUrl(env, provider, state), [oauthCookie(env, provider, state, shareId)]);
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
		return await finishLogin(env, provider, identity, saved.shareId, deps, cleared);
	} catch (e) {
		console.log(JSON.stringify({ event: "auth.login_failed", provider, error: e instanceof Error ? e.message : "unknown" }));
		return fail("server");
	}
}

async function finishLogin(
	env: AppEnv,
	provider: Provider,
	identity: ProviderIdentity,
	shareId: string | null,
	deps: OAuthDeps,
	cleared: string,
): Promise<Response> {
	const now = deps.now();
	const found = await findAccount(env.DB, provider, identity.providerUserId);
	const userId = found?.userId ?? (await createUser(env.DB, provider, identity.providerUserId, now));
	if (provider === "google" && identity.refreshToken) {
		await saveGoogleRefreshToken(env.DB, env.PROVIDER_TOKEN_KEY, identity.providerUserId, identity.refreshToken);
	}
	const cookies = await issueSession(env, userId, now);
	// 공유 페이지에서 로그인했으면 그리로 돌아간다. 목표가 없는 새 사용자도 목표 없이 베팅할 수 있으므로 공유 페이지로.
	if (shareId) {
		if (!found) recordShare(env, "signup");
		return redirect(`/s/${shareId}`, [cleared, ...cookies]);
	}
	return redirect(found?.hasGoal ? "/home" : "/goal", [cleared, ...cookies]);
}

/**
 * 탈퇴(계정 화면). 소셜 연결을 해제하고 사용자를 지운다(목표·기록·세션 등은 CASCADE).
 * 카카오는 어드민 키로, 구글은 저장해 둔 리프레시 토큰으로 해제한다. 개발용 사용자로 대신하지 않는다(실제 세션만).
 * 연결 해제가 실패해도 데이터는 지운다(탈퇴하면 즉시 삭제). 실패는 회원번호 없이 남긴다.
 */
async function withdraw(request: Request, env: AppEnv, deps: OAuthDeps): Promise<Response> {
	const userId = await readSessionUserId(request, env, deps.now());
	if (!userId) return json({ ok: false, error: "unauthorized" }, { status: 401 });
	try {
		const account = await env.DB.prepare(
			"SELECT provider, provider_user_id, refresh_token_enc FROM accounts WHERE user_id = ? LIMIT 1",
		)
			.bind(userId)
			.first<LinkedProviderAccount>();
		if (account && !(await unlink(env, account, deps))) {
			console.log(JSON.stringify({ event: "auth.unlink_failed", provider: account.provider }));
		}
		await env.DB.prepare("DELETE FROM users WHERE id = ?").bind(userId).run();
	} catch (e) {
		console.log(JSON.stringify({ event: "auth.withdraw_failed", error: e instanceof Error ? e.message : "unknown" }));
		return json({ ok: false, error: "server" }, { status: 500 });
	}
	return withCookies(json({ ok: true }), clearSessionCookies(env));
}

interface LinkedProviderAccount {
	provider: Provider;
	provider_user_id: string;
	refresh_token_enc: string | null;
}

async function unlink(env: AppEnv, account: LinkedProviderAccount, deps: OAuthDeps): Promise<boolean> {
	try {
		if (account.provider === "kakao") return await unlinkKakao(env, account.provider_user_id, deps);
		// 구글이 리프레시 토큰을 주지 않은 계정(이미 동의한 상태로 다시 가입)은 해제할 수 없다.
		if (!account.refresh_token_enc) return false;
		const token = await decryptToken(env.PROVIDER_TOKEN_KEY, account.refresh_token_enc, tokenContext("google", account.provider_user_id));
		return token !== null && (await revokeGoogle(token, deps));
	} catch {
		return false;
	}
}
