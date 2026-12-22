// 가입 쿠키. 처음 보는 소셜 계정은 이름과 만 14세 이상 확인을 받은 뒤에 사용자를 만들므로, 그때까지 확인된 계정을 담아 둔다.
// 주소에 넣지 않는 이유: 방문 기록·Referer·로그에 남지 않게.
// 값은 base64url(JSON).만료ms.base64url(HMAC).

import { isShareId } from "../shared/share.ts";
import { getCookie, serializeCookie } from "./cookie.ts";
import type { AppEnv } from "./env.ts";
import type { Provider } from "./oauth.ts";
import { fromBase64Url, isSecureOrigin, signWithSessionKey, toBase64Url, verifyWithSessionKey } from "./session.ts";

const JOIN_COOKIE = "ns_join";
/** 이름을 정하는 데 머무를 수 있는 시간 */
const JOIN_TTL_MS = 15 * 60 * 1000;
/** 가입 요청(/auth/join)에만 실려 가게 한다. */
const JOIN_COOKIE_PATH = "/auth";

export interface PendingJoin {
	provider: Provider;
	providerUserId: string;
	/** 가입 뒤 돌아갈 공유 페이지 */
	shareId: string | null;
	/** PROVIDER_TOKEN_KEY 로 암호화한 구글 리프레시 토큰(탈퇴 때 연결 해제용). 계정 행에 그대로 저장한다. */
	refreshTokenEnc: string | null;
}

export async function joinCookie(env: AppEnv, pending: PendingJoin, now: Date): Promise<string> {
	const body = `${toBase64Url(new TextEncoder().encode(JSON.stringify(pending)))}.${now.getTime() + JOIN_TTL_MS}`;
	const sig = await signWithSessionKey(env, signedMessage(body));
	return serializeCookie(JOIN_COOKIE, `${body}.${sig}`, { path: JOIN_COOKIE_PATH, maxAge: JOIN_TTL_MS / 1000, secure: isSecureOrigin(env) });
}

export function clearJoinCookie(env: AppEnv): string {
	return serializeCookie(JOIN_COOKIE, "", { path: JOIN_COOKIE_PATH, maxAge: 0, secure: isSecureOrigin(env) });
}

/** 없거나 서명이 틀렸거나 만료면 null */
export async function readJoinCookie(request: Request, env: AppEnv, now: Date): Promise<PendingJoin | null> {
	const value = getCookie(request.headers.get("cookie"), JOIN_COOKIE);
	const [payload, exp, sig, ...rest] = value?.split(".") ?? [];
	if (payload === undefined || exp === undefined || sig === undefined || rest.length > 0) return null;
	if (!(await verifyWithSessionKey(env, signedMessage(`${payload}.${exp}`), sig))) return null;
	const expiresAt = Number(exp);
	if (!Number.isSafeInteger(expiresAt) || expiresAt <= now.getTime()) return null;
	return parsePending(fromBase64Url(payload));
}

/** 액세스 토큰(`id.만료`)과 서명 대상이 겹치지 않게 용도를 붙인다. */
function signedMessage(body: string): string {
	return `join.${body}`;
}

function parsePending(bytes: Uint8Array | null): PendingJoin | null {
	if (!bytes) return null;
	let v: unknown;
	try {
		v = JSON.parse(new TextDecoder().decode(bytes));
	} catch {
		return null;
	}
	if (typeof v !== "object" || v === null) return null;
	const { provider, providerUserId, shareId, refreshTokenEnc } = v as Record<string, unknown>;
	if (provider !== "kakao" && provider !== "google") return null;
	if (typeof providerUserId !== "string" || providerUserId.length === 0) return null;
	if (shareId !== null && !(typeof shareId === "string" && isShareId(shareId))) return null;
	if (refreshTokenEnc !== null && typeof refreshTokenEnc !== "string") return null;
	return { provider, providerUserId, shareId, refreshTokenEnc };
}
