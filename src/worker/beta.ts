// 베타 초대. 정식 출시(SERVICE_OPEN_DAY) 전에는 초대받은 사람만 계정을 만든다.
// 초대 링크 /auth/beta?code=<BETA_INVITE_CODE> 를 열면 서명된 초대 쿠키를 심고 로그인 화면으로 보낸다.
// 이미 가입한 사람의 로그인은 막지 않는다. 막는 곳은 새 계정을 만드는 곳(로그인 콜백, /auth/join)뿐이다.
// 베타 참여자의 친구가 공유 링크로 들어와 베팅할 수 있게, 실제 있는 공유 링크로 들어온 가입도 받는다.

import { addDays, deadlineOf, isServiceOpen, SERVICE_OPEN_DAY } from "../shared/day.ts";
import { getCookie, serializeCookie } from "./cookie.ts";
import type { AppEnv } from "./env.ts";
import { isSecureOrigin, signWithSessionKey, verifyWithSessionKey } from "./session.ts";

const BETA_COOKIE = "ns_beta";
/** 로그인 시작·콜백·가입(/auth/*)에만 실려 가게 한다. */
const BETA_COOKIE_PATH = "/auth";

/** 정식 출시 시각(한국 12/26 04:00). 초대 쿠키는 이때 끝난다. */
function openAt(): Date {
	return deadlineOf(addDays(SERVICE_OPEN_DAY, -1));
}

/** 초대 코드가 맞는지. 코드를 비우거나 0 으로 두면 초대를 받지 않는다. 길이 말고는 시간 차가 나지 않게 비교한다. */
export function isInviteCode(env: AppEnv, code: string | null): boolean {
	const expected = env.BETA_INVITE_CODE;
	if (!code || !expected || expected === "0") return false;
	const a = new TextEncoder().encode(code);
	const b = new TextEncoder().encode(expected);
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
	return diff === 0;
}

export async function betaCookie(env: AppEnv, now: Date): Promise<string> {
	const exp = openAt().getTime();
	const sig = await signWithSessionKey(env, signedMessage(exp));
	return serializeCookie(BETA_COOKIE, `${exp}.${sig}`, {
		path: BETA_COOKIE_PATH,
		maxAge: Math.max(0, (exp - now.getTime()) / 1000),
		secure: isSecureOrigin(env),
	});
}

async function hasBetaInvite(request: Request, env: AppEnv, now: Date): Promise<boolean> {
	const value = getCookie(request.headers.get("cookie"), BETA_COOKIE);
	const [exp, sig, ...rest] = value?.split(".") ?? [];
	if (exp === undefined || sig === undefined || rest.length > 0) return false;
	const expiresAt = Number(exp);
	if (!Number.isSafeInteger(expiresAt) || expiresAt <= now.getTime()) return false;
	return verifyWithSessionKey(env, signedMessage(expiresAt), sig);
}

/** 가입·액세스 토큰과 서명 대상이 겹치지 않게 용도를 붙인다. */
function signedMessage(exp: number): string {
	return `beta.${exp}`;
}

async function shareLinkExists(db: D1Database, shareId: string): Promise<boolean> {
	return (await db.prepare("SELECT 1 FROM share_links WHERE id = ?").bind(shareId).first()) !== null;
}

/** 지금 새 계정을 만들어도 되는지. 정식 출시 뒤이거나, 초대 쿠키가 있거나, 실제 있는 공유 링크로 들어왔으면 된다. */
export async function canCreateAccount(request: Request, env: AppEnv, now: Date, shareId: string | null): Promise<boolean> {
	if (isServiceOpen(now)) return true;
	if (await hasBetaInvite(request, env, now)) return true;
	return shareId !== null && (await shareLinkExists(env.DB, shareId));
}
