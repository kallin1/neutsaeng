import type { Provider } from "./oauth.ts";
import { encryptToken } from "./token-crypto.ts";

/** 가입 때 이름을 받기 전에 만든 사용자의 표시 이름. 제공자 닉네임은 받지 않는다. */
export const DEFAULT_DISPLAY_NAME = "참여자";

export interface LinkedAccount {
	userId: string;
	hasGoal: boolean;
}

export async function findAccount(db: D1Database, provider: Provider, providerUserId: string): Promise<LinkedAccount | null> {
	const row = await db
		.prepare(
			`SELECT a.user_id, g.user_id IS NOT NULL AS has_goal
			 FROM accounts a LEFT JOIN goals g ON g.user_id = a.user_id
			 WHERE a.provider = ? AND a.provider_user_id = ?`,
		)
		.bind(provider, providerUserId)
		.first<{ user_id: string; has_goal: number }>();
	return row ? { userId: row.user_id, hasGoal: row.has_goal === 1 } : null;
}

/**
 * 새 사용자와 연결 계정을 만든다. 같은 계정으로 동시에 처음 로그인하면 먼저 만든 쪽을 쓰고 이번에 만든 사용자는 지운다.
 * 돌려주는 값은 그 계정의 user_id.
 */
export async function createUser(
	db: D1Database,
	provider: Provider,
	providerUserId: string,
	now: Date,
	displayName = DEFAULT_DISPLAY_NAME,
): Promise<string> {
	const userId = crypto.randomUUID();
	const [, linked] = await db.batch([
		db.prepare("INSERT INTO users (id, display_name, created_at) VALUES (?, ?, ?)").bind(userId, displayName, now.getTime()),
		db
			.prepare("INSERT OR IGNORE INTO accounts (provider, provider_user_id, user_id) VALUES (?, ?, ?)")
			.bind(provider, providerUserId, userId),
	]);
	if (linked && linked.meta.changes > 0) return userId;

	await db.prepare("DELETE FROM users WHERE id = ?").bind(userId).run();
	const existing = await findAccount(db, provider, providerUserId);
	if (!existing) throw new Error("account link vanished");
	return existing.userId;
}

/** 암호화할 때 묶는 저장 위치. 다른 계정 행으로 옮긴 토큰은 풀리지 않는다. */
export function tokenContext(provider: Provider, providerUserId: string): string {
	return `${provider}:${providerUserId}`;
}

/** 구글 리프레시 토큰을 암호화해 둔다(탈퇴 때 연결 해제용). 새로 받으면 덮어쓴다. */
export async function saveGoogleRefreshToken(db: D1Database, secret: string, providerUserId: string, token: string): Promise<void> {
	await storeSealedGoogleRefreshToken(db, providerUserId, await sealGoogleRefreshToken(secret, providerUserId, token));
}

export function sealGoogleRefreshToken(secret: string, providerUserId: string, token: string): Promise<string> {
	return encryptToken(secret, token, tokenContext("google", providerUserId));
}

/** 암호화한 채로 받은 토큰(가입 쿠키)을 그대로 둔다. */
export async function storeSealedGoogleRefreshToken(db: D1Database, providerUserId: string, sealed: string): Promise<void> {
	await db
		.prepare("UPDATE accounts SET refresh_token_enc = ? WHERE provider = 'google' AND provider_user_id = ?")
		.bind(sealed, providerUserId)
		.run();
}
