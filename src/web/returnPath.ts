import { dropOnce, putOnce, tabStore, takeOnce, type OnceStore } from "./tabOnce.ts";

/**
 * 로그인 때문에 떠난 화면 주소. 로그인 뒤 홈이나 목표 등록에 들어올 때 한 번 꺼내 그 화면으로 돌아간다(이 탭에만 저장).
 */
const KEY = "ns_return";

const RETURN_PATHS: readonly string[] = ["/card/result", "/friends", "/history", "/account", "/goal/edit", "/bets"];

export function isReturnPath(path: unknown): path is string {
	return typeof path === "string" && (RETURN_PATHS.includes(path) || /^\/card\/day\?date=\d{4}-\d{2}-\d{2}$/.test(path));
}

/** 돌아갈 수 없는 화면에서 떠났으면 앞서 남은 값도 지운다. 마지막에 보던 화면이 아니다 */
export function rememberReturnPath(path: string, now = Date.now(), store: OnceStore | null = tabStore()): void {
	if (isReturnPath(path)) putOnce(KEY, { path }, now, store);
	else dropOnce(KEY, store);
}

export function forgetReturnPath(store: OnceStore | null = tabStore()): void {
	dropOnce(KEY, store);
}

/** 꺼내면서 지운다. 남겨 두면 홈에 갈 때마다 그 화면으로 튕긴다 */
export function takeReturnPath(now = Date.now(), store: OnceStore | null = tabStore()): string | null {
	const path = takeOnce(KEY, now, store)?.path;
	return isReturnPath(path) ? path : null;
}
