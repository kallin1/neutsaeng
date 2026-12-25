/**
 * 로그인 때문에 떠난 공유 카드 주소. 로그인 뒤 홈에 들어올 때 한 번 꺼내 그 카드로 돌아간다(이 탭에만 저장).
 */
const KEY = "ns_return";
export const RETURN_LIMIT_MS = 10 * 60 * 1000;

export type ReturnStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** 저장소를 막은 브라우저는 접근만 해도 예외를 던진다 */
function tabStore(): ReturnStore | null {
	try {
		return window.sessionStorage;
	} catch {
		return null;
	}
}

export function isReturnPath(path: unknown): path is string {
	return typeof path === "string" && (path === "/card/result" || /^\/card\/day\?date=\d{4}-\d{2}-\d{2}$/.test(path));
}

export function rememberReturnPath(path: string, now = Date.now(), store: ReturnStore | null = tabStore()): void {
	if (!isReturnPath(path)) return;
	try {
		store?.setItem(KEY, JSON.stringify({ path, at: now }));
	} catch {
		// 저장하지 못하면 로그인 뒤 홈으로 간다
	}
}

/** 꺼내면서 지운다. 남겨 두면 홈에 갈 때마다 카드로 튕긴다 */
export function takeReturnPath(now = Date.now(), store: ReturnStore | null = tabStore()): string | null {
	try {
		const raw = store?.getItem(KEY);
		if (!raw) return null;
		store?.removeItem(KEY);
		return validPathOf(JSON.parse(raw), now);
	} catch {
		return null;
	}
}

function validPathOf(value: unknown, now: number): string | null {
	if (typeof value !== "object" || value === null) return null;
	const { path, at } = value as Record<string, unknown>;
	if (!isReturnPath(path) || typeof at !== "number") return null;
	const age = now - at;
	return age >= 0 && age <= RETURN_LIMIT_MS ? path : null;
}
