import { deadlineOf, judgeDateOf } from "../shared/day.ts";
import { getCookie, serializeCookie } from "./cookie.ts";
import type { AppEnv } from "./env.ts";

/** 로컬 개발에서 로그인 없이 쓰는 고정 사용자 */
export const DEV_USER_ID = "dev-local";

/**
 * 로컬 개발인지. 참이면 로그인 없이 개발용 사용자로 대신하고 /api/dev/* 가 열린다.
 * APP_ORIGIN 은 빌드 모드로 정해져 개발 모드로 잘못 배포하면 운영에서도 참이 되므로,
 * DEV_MODE=1 까지 있어야 한다(로컬 .dev.vars 는 1, 운영 비밀값은 0 으로 등록한다).
 */
export function isLocalDev(env: AppEnv): boolean {
	return env.DEV_MODE === "1" && env.APP_ORIGIN.startsWith("http://localhost");
}

/** 액세스 토큰은 짧게 두고, 만료되면 리프레시 토큰으로 새로 받는다(탈퇴·로그아웃이 다른 기기에 늦게 닿는 시간을 줄이려고). */
export const ACCESS_TTL_MS = 15 * 60 * 1000;
/** 시즌(~12/31)과 결과 공개(1/1)를 다시 로그인하지 않고 넘길 수 있는 길이 */
export const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export const ACCESS_COOKIE = "ns_at";
export const REFRESH_COOKIE = "ns_rt";
/** 리프레시 토큰은 갱신·로그아웃 요청에만 실려 가게 한다. */
const REFRESH_COOKIE_PATH = "/auth";

/**
 * 요청한 사람의 user_id. 로그인 안 했으면 null(API 는 401).
 * 로컬에서는 세션이 없을 때만 개발용 사용자로 대신한다(운영에서는 절대 대신하지 않는다).
 */
export async function getSessionUserId(request: Request, env: AppEnv, now = new Date()): Promise<string | null> {
	const userId = await readSessionUserId(request, env, now);
	if (userId) return userId;
	return isLocalDev(env) ? DEV_USER_ID : null;
}

/** 세션 쿠키만 본다(개발용 사용자로 대신하지 않는다). 탈퇴처럼 실제 계정이 있어야 하는 요청에 쓴다. */
export async function readSessionUserId(request: Request, env: AppEnv, now = new Date()): Promise<string | null> {
	const token = getCookie(request.headers.get("cookie"), ACCESS_COOKIE);
	if (!token || !env.SESSION_SIGNING_KEY) return null;
	return verifyAccessToken(token, env.SESSION_SIGNING_KEY, now);
}

/**
 * 새 세션: 리프레시 토큰은 해시만 저장하고, 두 토큰을 쿠키로 돌려준다(Set-Cookie 값들).
 * 로그인과 갱신이 모두 여기를 지나고, 액세스 토큰은 판정일 경계(새벽 4시)를 넘기지 않아 날이 바뀐 뒤 첫 인증 요청도 갱신을 거친다.
 * 그래서 마지막 접속 판정일(사전 생성 대상 선정용)은 여기서만 적는다. 실패해도 세션은 준다.
 */
export async function issueSession(env: AppEnv, userId: string, now: Date): Promise<string[]> {
	// 키가 없으면 아무것도 쓰기 전에 실패한다(리프레시 세션·접속일만 남고 세션은 안 나가는 일이 없게).
	const key = signingKey(env);
	const refresh = newRefreshToken();
	const at = now.getTime();
	const touched = touchLastSeen(env.DB, userId, judgeDateOf(now)).catch(() => undefined);
	await env.DB.batch([
		// 만료된 세션은 그 사용자가 다시 로그인할 때 치운다.
		env.DB.prepare("DELETE FROM refresh_sessions WHERE user_id = ? AND expires_at <= ?").bind(userId, at),
		env.DB.prepare("INSERT INTO refresh_sessions (token_hash, user_id, issued_at, expires_at) VALUES (?, ?, ?, ?)").bind(
			await hashToken(refresh),
			userId,
			at,
			at + REFRESH_TTL_MS,
		),
	]);
	await touched;
	const access = await signAccessToken(userId, key, now);
	const accessMaxAge = Math.ceil((accessExpiresAt(now) - now.getTime()) / 1000);
	const secure = isSecureOrigin(env);
	return [
		serializeCookie(ACCESS_COOKIE, access, { path: "/", maxAge: accessMaxAge, secure }),
		serializeCookie(REFRESH_COOKIE, refresh, { path: REFRESH_COOKIE_PATH, maxAge: REFRESH_TTL_MS / 1000, secure }),
	];
}

/** 마지막 접속 판정일(사전 생성 대상 선정용). issueSession 에서 부른다. 날짜가 같으면 쓰지 않는다(무료 쓰기 한도 절약). */
export async function touchLastSeen(db: D1Database, userId: string, judgeDate: string): Promise<void> {
	await db
		.prepare(
			`INSERT INTO last_seen (user_id, judge_date) VALUES (?, ?)
			 ON CONFLICT(user_id) DO UPDATE SET judge_date = excluded.judge_date
			 WHERE last_seen.judge_date < excluded.judge_date`,
		)
		.bind(userId, judgeDate)
		.run();
}

/**
 * 리프레시 토큰 회전. 쓴 토큰은 지우고 새 세션을 준다.
 * 지우면서 읽어서(DELETE … RETURNING) 같은 토큰으로 두 번 갱신할 수 없다.
 */
export async function rotateSession(
	request: Request,
	env: AppEnv,
	now: Date,
): Promise<{ userId: string; cookies: string[] } | null> {
	const token = getCookie(request.headers.get("cookie"), REFRESH_COOKIE);
	if (!token) return null;
	const row = await env.DB.prepare("DELETE FROM refresh_sessions WHERE token_hash = ? RETURNING user_id, expires_at")
		.bind(await hashToken(token))
		.first<{ user_id: string; expires_at: number }>();
	if (!row || row.expires_at <= now.getTime()) return null;
	return { userId: row.user_id, cookies: await issueSession(env, row.user_id, now) };
}

/** 이 기기의 리프레시 토큰을 지운다(로그아웃). 액세스 토큰은 쿠키를 지우고 만료를 기다린다. */
export async function revokeSession(request: Request, env: AppEnv): Promise<void> {
	const token = getCookie(request.headers.get("cookie"), REFRESH_COOKIE);
	if (!token) return;
	await env.DB.prepare("DELETE FROM refresh_sessions WHERE token_hash = ?").bind(await hashToken(token)).run();
}

export function clearSessionCookies(env: AppEnv): string[] {
	const secure = isSecureOrigin(env);
	return [
		serializeCookie(ACCESS_COOKIE, "", { path: "/", maxAge: 0, secure }),
		serializeCookie(REFRESH_COOKIE, "", { path: REFRESH_COOKIE_PATH, maxAge: 0, secure }),
	];
}

/** 로컬(http://localhost)은 Secure 쿠키를 못 받는 브라우저가 있어 운영 주소(https)에서만 Secure 를 붙인다. */
export function isSecureOrigin(env: AppEnv): boolean {
	return env.APP_ORIGIN.startsWith("https://");
}

function signingKey(env: AppEnv): string {
	if (!env.SESSION_SIGNING_KEY) throw new Error("SESSION_SIGNING_KEY is not set");
	return env.SESSION_SIGNING_KEY;
}

// ── 액세스 토큰: base64url(user_id).만료ms.base64url(HMAC-SHA256) ──

/** 액세스 토큰 만료 시각. 15분이되 판정일 경계(다음 새벽 4시)는 넘기지 않는다. */
function accessExpiresAt(now: Date): number {
	return Math.min(now.getTime() + ACCESS_TTL_MS, deadlineOf(judgeDateOf(now)).getTime());
}

export async function signAccessToken(userId: string, key: string, now: Date): Promise<string> {
	const body = `${toBase64Url(utf8(userId))}.${accessExpiresAt(now)}`;
	const sig = await crypto.subtle.sign("HMAC", await hmacKey(key), utf8(body));
	return `${body}.${toBase64Url(new Uint8Array(sig))}`;
}

export async function verifyAccessToken(token: string, key: string, now: Date): Promise<string | null> {
	const [id, exp, sig, ...rest] = token.split(".");
	if (id === undefined || exp === undefined || sig === undefined || rest.length > 0) return null;
	const sigBytes = fromBase64Url(sig);
	if (!sigBytes) return null;
	if (!(await crypto.subtle.verify("HMAC", await hmacKey(key), sigBytes, utf8(`${id}.${exp}`)))) return null;
	const expiresAt = Number(exp);
	if (!Number.isSafeInteger(expiresAt) || expiresAt <= now.getTime()) return null;
	const idBytes = fromBase64Url(id);
	return idBytes ? new TextDecoder().decode(idBytes) : null;
}

/** 세션 서명 키로 다른 값(가입 쿠키)에 서명한다. 메시지 앞에 용도를 붙여 액세스 토큰과 서로 바꿔 쓸 수 없게 한다. */
export async function signWithSessionKey(env: AppEnv, message: string): Promise<string> {
	const sig = await crypto.subtle.sign("HMAC", await hmacKey(signingKey(env)), utf8(message));
	return toBase64Url(new Uint8Array(sig));
}

export async function verifyWithSessionKey(env: AppEnv, message: string, sig: string): Promise<boolean> {
	const sigBytes = fromBase64Url(sig);
	if (!sigBytes || !env.SESSION_SIGNING_KEY) return false;
	return crypto.subtle.verify("HMAC", await hmacKey(env.SESSION_SIGNING_KEY), sigBytes, utf8(message));
}

let cachedKey: { raw: string; key: Promise<CryptoKey> } | undefined;

function hmacKey(raw: string): Promise<CryptoKey> {
	if (cachedKey?.raw !== raw) {
		const key = crypto.subtle.importKey("raw", utf8(raw), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
		cachedKey = { raw, key };
	}
	return cachedKey.key;
}

// ── 리프레시 토큰 ──

function newRefreshToken(): string {
	return toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

export async function hashToken(token: string): Promise<string> {
	const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", utf8(token)));
	return Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
}

// ── 인코딩 ──

function utf8(s: string): Uint8Array<ArrayBuffer> {
	return new TextEncoder().encode(s);
}

export function toBase64Url(bytes: Uint8Array): string {
	let bin = "";
	for (const b of bytes) bin += String.fromCharCode(b);
	return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromBase64Url(s: string): Uint8Array<ArrayBuffer> | null {
	if (!/^[A-Za-z0-9_-]*$/.test(s)) return null;
	try {
		return Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
	} catch {
		return null;
	}
}
