// 카카오·구글 OAuth 인가 코드 흐름. 제공자 토큰은 사용자 ID 를 얻는 데만 쓰고 저장하지 않는다.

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

export function authorizeUrl(env: AppEnv, provider: Provider, state: string): string {
	const params: Record<string, string> =
		provider === "kakao"
			? { client_id: env.KAKAO_REST_API_KEY, redirect_uri: redirectUri(env, provider), response_type: "code", state }
			: {
					client_id: env.GOOGLE_CLIENT_ID,
					redirect_uri: redirectUri(env, provider),
					response_type: "code",
					scope: "openid",
					state,
				};
	const base = provider === "kakao" ? "https://kauth.kakao.com/oauth/authorize" : "https://accounts.google.com/o/oauth2/v2/auth";
	return `${base}?${new URLSearchParams(params)}`;
}

// ── state 쿠키(CSRF 방지). 콜백에서 쿼리의 state 와 같아야 한다. ──

export function newState(): string {
	return toBase64Url(crypto.getRandomValues(new Uint8Array(16)));
}

export function oauthCookie(env: AppEnv, provider: Provider, state: string): string {
	return serializeCookie(OAUTH_COOKIE, `${provider}.${state}`, {
		path: "/auth",
		maxAge: OAUTH_COOKIE_MAX_AGE_S,
		secure: isSecureOrigin(env),
	});
}

export function clearOAuthCookie(env: AppEnv): string {
	return serializeCookie(OAUTH_COOKIE, "", { path: "/auth", maxAge: 0, secure: isSecureOrigin(env) });
}

export function readOAuthCookie(request: Request): { provider: Provider; state: string } | null {
	const value = getCookie(request.headers.get("cookie"), OAUTH_COOKIE);
	const [provider, state, ...rest] = value?.split(".") ?? [];
	if ((provider !== "kakao" && provider !== "google") || !state || rest.length > 0) return null;
	return { provider, state };
}

// ── 인가 코드 → 제공자 사용자 ID ──

/** 제공자 사용자 ID. 실패하면 null. */
export interface ProviderIdentity {
	providerUserId: string;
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
	return { providerUserId: sub };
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
