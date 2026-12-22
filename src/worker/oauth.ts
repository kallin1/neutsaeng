// 카카오·구글 OAuth 인가 코드 흐름. 제공자 토큰은 사용자 ID 를 얻는 데 쓰고, 구글 리프레시 토큰만 탈퇴 때 연결 해제용으로 남긴다.

import { isShareId } from "../shared/share.ts";
import { getCookie, serializeCookie } from "./cookie.ts";
import type { AppEnv } from "./env.ts";
import { fromBase64Url, isSecureOrigin, toBase64Url } from "./session.ts";

export type Provider = "kakao" | "google";

export interface OAuthDeps {
	fetch: typeof fetch;
	now: () => Date;
}

/** 제공자 응답이 늦으면 사용자가 빈 화면을 오래 보므로 끊는다. */
const PROVIDER_TIMEOUT_MS = 5_000;

const OAUTH_COOKIE = "ns_oauth";
/** 제공자 화면에 머무를 수 있는 시간 */
const OAUTH_COOKIE_MAX_AGE_S = 600;

export function redirectUri(env: AppEnv, provider: Provider): string {
	return `${env.APP_ORIGIN}/auth/${provider}/callback`;
}

/** consent: 구글 동의 화면을 다시 띄운다. */
export function authorizeUrl(env: AppEnv, provider: Provider, state: string, consent = false): string {
	const params: Record<string, string> =
		provider === "kakao"
			? { client_id: env.KAKAO_REST_API_KEY, redirect_uri: redirectUri(env, provider), response_type: "code", state }
			: {
					client_id: env.GOOGLE_CLIENT_ID,
					redirect_uri: redirectUri(env, provider),
					response_type: "code",
					scope: "openid",
					// 탈퇴 때 다시 로그인하지 않고 연결을 해제하려고 리프레시 토큰을 받는다.
					access_type: "offline",
					...(consent ? { prompt: "consent" } : {}),
					state,
				};
	const base = provider === "kakao" ? "https://kauth.kakao.com/oauth/authorize" : "https://accounts.google.com/o/oauth2/v2/auth";
	return `${base}?${new URLSearchParams(params)}`;
}

// ── state 쿠키(CSRF 방지). 콜백에서 쿼리의 state 와 같아야 한다. ──

export function newState(): string {
	return toBase64Url(crypto.getRandomValues(new Uint8Array(16)));
}

/**
 * 값은 `${provider}.${state}[.${shareId}][.consent]`. 공유 ID 는 로그인 후 돌아갈 공유 페이지(선택).
 * consent 는 동의 화면을 다시 거친 표시. 그래도 리프레시 토큰이 없을 때 또 보내지 않으려고 둔다.
 */
export function oauthCookie(env: AppEnv, provider: Provider, state: string, shareId: string | null = null, consent = false): string {
	const value = [provider, state, ...(shareId ? [shareId] : []), ...(consent ? [CONSENT_MARK] : [])].join(".");
	return serializeCookie(OAUTH_COOKIE, value, {
		path: "/auth",
		maxAge: OAUTH_COOKIE_MAX_AGE_S,
		secure: isSecureOrigin(env),
	});
}

export function clearOAuthCookie(env: AppEnv): string {
	return serializeCookie(OAUTH_COOKIE, "", { path: "/auth", maxAge: 0, secure: isSecureOrigin(env) });
}

const CONSENT_MARK = "consent";

export interface OAuthCookieValue {
	provider: Provider;
	state: string;
	shareId: string | null;
	consent: boolean;
}

export function readOAuthCookie(request: Request): OAuthCookieValue | null {
	const value = getCookie(request.headers.get("cookie"), OAUTH_COOKIE);
	const [provider, state, ...extra] = value?.split(".") ?? [];
	if ((provider !== "kakao" && provider !== "google") || !state) return null;
	const consent = extra.at(-1) === CONSENT_MARK;
	if (consent) extra.pop();
	const [shareId, ...rest] = extra;
	if (rest.length > 0 || (shareId !== undefined && !isShareId(shareId))) return null;
	return { provider, state, shareId: shareId ?? null, consent };
}

// ── 인가 코드 → 제공자 사용자 ID ──

/** 제공자 사용자 ID. 실패하면 null. */
export interface ProviderIdentity {
	providerUserId: string;
	/** 구글이 처음 동의할 때만 준다. */
	refreshToken?: string;
}

export async function exchangeCode(
	env: AppEnv,
	provider: Provider,
	code: string,
	deps: OAuthDeps,
): Promise<ProviderIdentity | null> {
	try {
		return provider === "kakao" ? await kakaoIdentity(env, code, deps) : await googleIdentity(env, code, deps);
	} catch {
		return null;
	}
}

async function kakaoIdentity(env: AppEnv, code: string, deps: OAuthDeps): Promise<ProviderIdentity | null> {
	const token = await postForm(deps, "https://kauth.kakao.com/oauth/token", {
		grant_type: "authorization_code",
		client_id: env.KAKAO_REST_API_KEY,
		client_secret: env.KAKAO_CLIENT_SECRET,
		redirect_uri: redirectUri(env, "kakao"),
		code,
	});
	const accessToken = stringField(token, "access_token");
	if (!accessToken) return null;
	const res = await deps.fetch("https://kapi.kakao.com/v2/user/me", {
		headers: { authorization: `Bearer ${accessToken}` },
		signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
	});
	if (!res.ok) return null;
	const me: unknown = await res.json();
	const id = isRecord(me) ? me.id : undefined;
	if (typeof id !== "number" && typeof id !== "string") return null;
	return { providerUserId: String(id) };
}

const GOOGLE_ISSUERS = ["https://accounts.google.com", "accounts.google.com"];

/**
 * id_token 의 sub 를 쓴다. 토큰 엔드포인트에서 TLS 로 직접 받은 id_token 은 OIDC 규격상 서명 검증을 생략할 수 있어
 * (공개 키를 받아 오는 요청과 CPU 를 아끼려고) iss·aud·exp 만 확인한다.
 */
async function googleIdentity(env: AppEnv, code: string, deps: OAuthDeps): Promise<ProviderIdentity | null> {
	const token = await postForm(deps, "https://oauth2.googleapis.com/token", {
		grant_type: "authorization_code",
		client_id: env.GOOGLE_CLIENT_ID,
		client_secret: env.GOOGLE_CLIENT_SECRET,
		redirect_uri: redirectUri(env, "google"),
		code,
	});
	const claims = decodeJwtPayload(stringField(token, "id_token"));
	if (!claims) return null;
	const sub = claims.sub;
	const exp = claims.exp;
	if (typeof claims.iss !== "string" || !GOOGLE_ISSUERS.includes(claims.iss)) return null;
	if (claims.aud !== env.GOOGLE_CLIENT_ID) return null;
	if (typeof exp !== "number" || exp * 1000 <= deps.now().getTime()) return null;
	if (typeof sub !== "string" || sub.length === 0) return null;
	return { providerUserId: sub, refreshToken: stringField(token, "refresh_token") };
}

function decodeJwtPayload(jwt: string | undefined): Record<string, unknown> | null {
	const payload = jwt?.split(".")[1];
	const bytes = payload === undefined ? null : fromBase64Url(payload);
	if (!bytes) return null;
	try {
		const v: unknown = JSON.parse(new TextDecoder().decode(bytes));
		return isRecord(v) ? v : null;
	} catch {
		return null;
	}
}

async function postForm(deps: OAuthDeps, url: string, form: Record<string, string>): Promise<unknown> {
	const res = await deps.fetch(url, {
		method: "POST",
		headers: { "content-type": "application/x-www-form-urlencoded;charset=utf-8" },
		body: new URLSearchParams(form),
		signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
	});
	if (!res.ok) return null;
	return res.json();
}

function stringField(v: unknown, key: string): string | undefined {
	const field = isRecord(v) ? v[key] : undefined;
	return typeof field === "string" && field.length > 0 ? field : undefined;
}

function isRecord(v: unknown): v is Record<string, unknown> {
	return typeof v === "object" && v !== null;
}

// ── 연결 해제(탈퇴) ──

/** 카카오: 어드민 키로 회원번호의 연결을 끊는다. */
export async function unlinkKakao(env: AppEnv, providerUserId: string, deps: OAuthDeps): Promise<boolean> {
	const res = await deps.fetch("https://kapi.kakao.com/v1/user/unlink", {
		method: "POST",
		headers: {
			authorization: `KakaoAK ${env.KAKAO_ADMIN_KEY}`,
			"content-type": "application/x-www-form-urlencoded;charset=utf-8",
		},
		body: new URLSearchParams({ target_id_type: "user_id", target_id: providerUserId }),
		signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
	});
	return res.ok;
}

/** 구글: 저장해 둔 리프레시 토큰을 폐기하면 이 앱에 준 권한이 함께 없어진다. */
export async function revokeGoogle(refreshToken: string, deps: OAuthDeps): Promise<boolean> {
	const res = await deps.fetch("https://oauth2.googleapis.com/revoke", {
		method: "POST",
		headers: { "content-type": "application/x-www-form-urlencoded;charset=utf-8" },
		body: new URLSearchParams({ token: refreshToken }),
		signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
	});
	return res.ok;
}
