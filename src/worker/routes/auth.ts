import { isNameAllowed } from "../../copy/index.ts";
import { normalizeDisplayName } from "../../shared/me.ts";
import { isServiceOpen } from "../../shared/day.ts";
import { shareIdFromNext } from "../../shared/share.ts";
import {
	createUser,
	findAccount,
	saveGoogleRefreshToken,
	sealGoogleRefreshToken,
	storeSealedGoogleRefreshToken,
	tokenContext,
} from "../accounts.ts";
import { betaCookie, canCreateAccount, isInviteCode } from "../beta.ts";
import type { AppEnv } from "../env.ts";
import { forbidden, isSameOrigin, json, notFound, redirect } from "../http.ts";
import { clearJoinCookie, joinCookie, readJoinCookie } from "../join-cookie.ts";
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
	type OAuthCookieValue,
	type OAuthDeps,
	type Provider,
	type ProviderIdentity,
} from "../oauth.ts";
import { clearSessionCookies, getSessionUserId, issueSession, revokeSession, rotateSession, takeRefreshToken } from "../session.ts";
import { decryptToken } from "../token-crypto.ts";
import { loadHomeView } from "./home.ts";
import { loadAccountView } from "./me.ts";

const defaultDeps: OAuthDeps = { fetch: (input, init) => fetch(input, init), now: () => new Date() };

/** /auth/* */
export async function handleAuth(request: Request, env: AppEnv, url: URL, deps: OAuthDeps = defaultDeps): Promise<Response> {
	const login = /^\/auth\/(kakao|google)(\/callback)?$/.exec(url.pathname);
	if (login && request.method === "GET") {
		const provider = login[1] as Provider;
		return login[2] ? handleCallback(request, env, url, provider, deps) : startLogin(env, provider, url);
	}
	if (url.pathname === "/auth/beta" && request.method === "GET") return acceptInvite(env, url, deps);

	const post = request.method === "POST" ? url.pathname : null;
	if (post === "/auth/entry" || post === "/auth/refresh" || post === "/auth/logout" || post === "/auth/withdraw" || post === "/auth/join") {
		if (!isSameOrigin(request, env.APP_ORIGIN)) return forbidden();
		if (post === "/auth/entry") return enter(request, env, deps);
		if (post === "/auth/refresh") return refresh(request, env, deps);
		if (post === "/auth/logout") return logout(request, env);
		if (post === "/auth/join") return join(request, env, deps);
		return withdraw(request, env, deps);
	}

	// TODO: 가입 확인 — 약관·개인정보 동의(AI 문구용 데이터가 OpenAI(국외)로 전송됨 고지)
	return notFound();
}

/**
 * GET /auth/beta?code=… — 베타 초대 링크. 코드가 맞으면 초대 쿠키를 심고 로그인 화면으로 보낸다.
 * 정식 출시 뒤에는 코드를 보지 않고 로그인 화면으로만 보낸다.
 */
async function acceptInvite(env: AppEnv, url: URL, deps: OAuthDeps): Promise<Response> {
	const now = deps.now();
	if (isServiceOpen(now)) return redirect("/login");
	if (!isInviteCode(env, url.searchParams.get("code"))) return redirect("/login?error=invite");
	return redirect("/login?invite=ok", [await betaCookie(env, now)]);
}

/** 액세스 토큰이 만료돼 API 가 401 을 주면 웹이 부른다. */
async function refresh(request: Request, env: AppEnv, deps: OAuthDeps): Promise<Response> {
	const rotated = await rotateSession(request, env, deps.now());
	if (!rotated) return withCookies(json({ ok: false, error: "unauthorized" }, { status: 401 }), clearSessionCookies(env));
	return withCookies(json({ ok: true }), rotated.cookies);
}

/**
 * POST /auth/entry — 앱을 처음 열 때 한 번. body { home: boolean }
 * 세션 확인, 만료됐으면 갱신, 계정 정보, 홈 데이터(home 이 true 일 때)를 한 번에 준다.
 * 따로 받으면 /api/me(401) → /auth/refresh → /api/me → /api/home 이 차례로 이어져 왕복 네 번을 기다린다.
 * 리프레시 쿠키는 /auth 로만 오므로 여기에 둔다.
 *   - 정상: 200 { ok, user, home, refreshed }
 *   - 로그인 안 함: 401 과 함께 세션 쿠키를 지운다(/auth/refresh 와 같다)
 */
async function enter(request: Request, env: AppEnv, deps: OAuthDeps): Promise<Response> {
	const now = deps.now();
	const wantsHome = (await readBody(request)).home === true;
	const current = await getSessionUserId(request, env, now);
	const userId = current ?? (await takeRefreshToken(request, env, now));
	const signedOut = () => withCookies(json({ ok: false, error: "unauthorized" }, { status: 401 }), clearSessionCookies(env));
	if (!userId) return signedOut();

	const [cookies, view] = await Promise.all([
		current ? [] : issueSession(env, userId, now),
		// 리프레시 토큰은 이미 새 것으로 바뀌었다. 데이터를 못 읽어도 새 쿠키는 줘야 로그인이 풀리지 않는다.
		Promise.all([loadAccountView(env.DB, userId), wantsHome ? loadHomeView(env.DB, userId, now) : null]).catch((e: unknown) => {
			console.error(JSON.stringify({ event: "auth.entry_failed", error: e instanceof Error ? e.message : "unknown" }));
			return "failed" as const;
		}),
	]);
	if (view === "failed") return withCookies(json({ ok: false, error: "server" }, { status: 500 }), cookies);
	const [user, home] = view;
	// 탈퇴한 뒤 남은 액세스 토큰
	if (!user) return signedOut();
	return withCookies(json({ ok: true, user, home, refreshed: !current }), cookies);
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
		return await finishLogin(request, env, provider, identity, saved, deps, cleared);
	} catch (e) {
		console.log(JSON.stringify({ event: "auth.login_failed", provider, error: e instanceof Error ? e.message : "unknown" }));
		return fail("server");
	}
}

async function finishLogin(
	request: Request,
	env: AppEnv,
	provider: Provider,
	identity: ProviderIdentity,
	saved: OAuthCookieValue,
	deps: OAuthDeps,
	cleared: string,
): Promise<Response> {
	const now = deps.now();
	const shareId = saved.shareId;
	const found = await findAccount(env.DB, provider, identity.providerUserId);
	// 처음 보는 계정은 아직 만들지 않고 가입 화면에서 이름과 나이 확인을 받는다.
	if (!found) {
		// 정식 출시 전에는 초대받은 사람만. 이름 입력까지 가기 전에 여기서 돌려보낸다.
		if (!(await canCreateAccount(request, env, now, shareId))) return redirect("/login?error=not_open", [cleared]);
		// 전에 동의만 하고 가입을 마치지 않은 구글 계정은 토큰을 다시 주지 않아, 탈퇴 때 연결을 해제할 수 있게 한 번 더 동의받는다.
		if (provider === "google" && !identity.refreshToken && !saved.consent) {
			const state = newState();
			return redirect(authorizeUrl(env, provider, state, true), [oauthCookie(env, provider, state, shareId, true)]);
		}
		const refreshTokenEnc =
			provider === "google" && identity.refreshToken
				? await sealGoogleRefreshToken(env.PROVIDER_TOKEN_KEY, identity.providerUserId, identity.refreshToken)
				: null;
		const pending = { provider, providerUserId: identity.providerUserId, shareId, refreshTokenEnc };
		return redirect("/join", [cleared, await joinCookie(env, pending, now)]);
	}
	if (provider === "google" && identity.refreshToken) {
		await saveGoogleRefreshToken(env.DB, env.PROVIDER_TOKEN_KEY, identity.providerUserId, identity.refreshToken);
	}
	const cookies = await issueSession(env, found.userId, now);
	return redirect(afterLoginPath(shareId, found.hasGoal), [cleared, ...cookies]);
}

/** 공유 페이지에서 로그인했으면 그리로 돌아간다. 목표가 없는 새 사용자도 목표 없이 베팅할 수 있으므로 공유 페이지로. */
function afterLoginPath(shareId: string | null, hasGoal: boolean): string {
	if (shareId) return `/s/${shareId}`;
	return hasGoal ? "/home" : "/goal";
}

/**
 * POST /auth/join — 가입 쿠키의 소셜 계정으로 사용자를 만들고 로그인한다. body { displayName, over14: true, agreePrivacy: true, agreeTransfer: true }
 *   - 정상: 200 { ok, next }  next 는 돌아갈 공유 페이지나 목표 등록
 *   - 가입 쿠키 없음·위조·만료: 401 join_expired (다시 로그인)
 *   - 이름: 400 bad_name / blocked_name (PATCH /api/me 와 같은 규칙)
 *   - 만 14세 이상 확인 없음: 400 age_not_confirmed
 *   - 개인정보 수집·이용 또는 국외 이전 동의 없음: 400 consent_required (동의 여부는 따로 저장하지 않는다. 가입 일시가 곧 동의 일시)
 *   - 정식 출시 전이고 초대 쿠키도 공유 링크도 없음: 403 not_open (가입 쿠키를 지운다)
 * 그 사이 같은 계정이 가입됐으면(다른 탭 등) 새로 만들지 않고 그 사용자로 로그인한다.
 */
async function join(request: Request, env: AppEnv, deps: OAuthDeps): Promise<Response> {
	const now = deps.now();
	const pending = await readJoinCookie(request, env, now);
	if (!pending) return withCookies(json({ ok: false, error: "join_expired" }, { status: 401 }), [clearJoinCookie(env)]);
	const found = await findAccount(env.DB, pending.provider, pending.providerUserId);
	if (!found && !(await canCreateAccount(request, env, now, pending.shareId))) {
		return withCookies(json({ ok: false, error: "not_open" }, { status: 403 }), [clearJoinCookie(env)]);
	}

	const body = await readBody(request);
	const name = normalizeDisplayName(body.displayName);
	if (!name) return json({ ok: false, error: "bad_name" }, { status: 400 });
	if (!isNameAllowed(name)) return json({ ok: false, error: "blocked_name" }, { status: 400 });
	if (body.over14 !== true) return json({ ok: false, error: "age_not_confirmed" }, { status: 400 });
	if (body.agreePrivacy !== true || body.agreeTransfer !== true) return json({ ok: false, error: "consent_required" }, { status: 400 });

	const userId = found?.userId ?? (await createUser(env.DB, pending.provider, pending.providerUserId, now, name));
	if (pending.provider === "google" && pending.refreshTokenEnc) {
		await storeSealedGoogleRefreshToken(env.DB, pending.providerUserId, pending.refreshTokenEnc);
	}
	const cookies = await issueSession(env, userId, now);
	if (!found && pending.shareId) recordShare(env, "signup");
	const next = afterLoginPath(pending.shareId, found?.hasGoal ?? false);
	return withCookies(json({ ok: true, next }), [clearJoinCookie(env), ...cookies]);
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
	try {
		const v: unknown = await request.json();
		return typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};
	} catch {
		return {};
	}
}

/**
 * 탈퇴(계정 화면). 소셜 연결을 해제하고 사용자를 지운다(목표·기록·세션 등은 CASCADE).
 * 카카오는 어드민 키로, 구글은 저장해 둔 리프레시 토큰으로 해제한다.
 * 연결 해제가 실패해도 데이터는 지운다(탈퇴하면 즉시 삭제). 실패는 회원번호 없이 남긴다.
 */
async function withdraw(request: Request, env: AppEnv, deps: OAuthDeps): Promise<Response> {
	const userId = await getSessionUserId(request, env, deps.now());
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
