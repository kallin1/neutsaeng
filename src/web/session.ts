/**
 * 세션(로그인 상태) 클라이언트. 세션 토큰은 HttpOnly 쿠키라 화면에서 읽지 않고, API 응답으로만 판단한다.
 */
import type { AccountView } from "../shared/me.ts";
import type { HomeView } from "../shared/home.ts";
import { noteRefreshed, noteRequest } from "./homeTiming.ts";
import { forgetPick } from "./pendingPick.ts";
import { forgetShare } from "./pendingShare.ts";
import { forgetReturnPath } from "./returnPath.ts";

let refreshing: Promise<boolean> | null = null;

/** 다른 탭이 멈춰 잠금을 놓지 않아도 이만큼만 기다린다 */
const LOCK_WAIT_MS = 5000;

/** 세션 쿠키를 바꾸는 요청은 탭끼리도 한 번에 하나만. 뒤에 온 탭은 앞 탭이 받은 새 쿠키로 보낸다 */
async function oneTabAtATime<T>(send: () => Promise<T>): Promise<T> {
	const locks = globalThis.navigator?.locks;
	if (!locks) return send();
	const waiting = new AbortController();
	const timer = setTimeout(() => waiting.abort(), LOCK_WAIT_MS);
	let sent: Promise<T> | null = null;
	const sendOnce = () => {
		clearTimeout(timer);
		return (sent ??= send());
	};
	try {
		await locks.request("ns_session", { signal: waiting.signal }, sendOnce);
	} catch {
		// 잠금을 얻지 못하면 잠금 없이 보낸다
	}
	return sendOnce();
}

/**
 * 세션 갱신. 리프레시 토큰은 한 번 쓰면 없어지므로, 여러 요청이 동시에 401 을 받아도 갱신은 한 번만 보낸다.
 */
export function refreshSession(): Promise<boolean> {
	refreshing ??= oneTabAtATime(() => {
		noteRequest("/auth/refresh");
		return fetch("/auth/refresh", { method: "POST", credentials: "same-origin" });
	})
		.then(
			(res) => res.ok,
			() => false,
		)
		.finally(() => {
			refreshing = null;
		});
	return refreshing;
}

/** API 요청. 액세스 토큰이 만료돼 401 이면 한 번 갱신하고 다시 보낸다. */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
	const send = () => {
		noteRequest(path);
		return fetch(path, { credentials: "same-origin", ...init });
	};
	const res = await send();
	if (res.status !== 401 || !(await refreshSession())) return res;
	return send();
}

export type MeResult = { ok: true; user: AccountView } | { ok: false; error: "unauthorized" | "server" | "network" };

/** 내 계정 정보. 401 은 세션 갱신까지 실패한 것이라 로그인 안 됨이다. */
export async function fetchMe(): Promise<MeResult> {
	try {
		const res = await apiFetch("/api/me");
		if (res.status === 401) return { ok: false, error: "unauthorized" };
		if (!res.ok) return { ok: false, error: "server" };
		const body = (await res.json()) as { user?: AccountView };
		return body.user ? { ok: true, user: body.user } : { ok: false, error: "server" };
	} catch {
		return { ok: false, error: "network" };
	}
}

/**
 * session loader 가 쓸 계정 정보. null 이면 로그인 화면으로 보낸다.
 * 일시적 오류에는 이미 받아 둔 값을 쓴다(처음 들어올 때는 없어서 null).
 */
export function accountAfter(result: MeResult, previous: AccountView | null): AccountView | null {
	if (result.ok) return result.user;
	return result.error === "unauthorized" ? null : previous;
}

/** 접속 요청으로 함께 받은 값을 다시 받지 않고 쓰는 시간. 그 사이 바뀔 일이 없을 만큼 짧게 */
const ENTRY_FRESH_MS = 5000;

let entering: Promise<MeResult> | null = null;
let entryHome: HomeView | null = null;
let entryAt = -Infinity;

const isEntryFresh = () => performance.now() - entryAt < ENTRY_FRESH_MS;

/** 앱을 처음 열 때 한 번: 세션 확인과 갱신, 계정, 홈 데이터를 요청 하나로 받는다. */
async function enter(withHome: boolean): Promise<MeResult> {
	// 갱신이 섞일 수 있어 다른 탭의 갱신과 겹치지 않게 하고, 이 탭의 다른 요청이 401 을 받으면 이 갱신을 기다리게 한다.
	const sending = oneTabAtATime(() => {
		noteRequest("/auth/entry");
		return fetch("/auth/entry", {
			method: "POST",
			credentials: "same-origin",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ home: withHome }),
		});
	});
	const refreshed = sending
		.then(
			(res) => res.ok,
			() => false,
		)
		.finally(() => {
			if (refreshing === refreshed) refreshing = null;
		});
	refreshing = refreshed;
	try {
		const res = await sending;
		if (res.status === 401) return { ok: false, error: "unauthorized" };
		if (!res.ok) return { ok: false, error: "server" };
		const body = (await res.json()) as { user?: AccountView; home?: HomeView | null; refreshed?: boolean };
		if (!body.user) return { ok: false, error: "server" };
		if (body.refreshed) noteRefreshed();
		entryHome = body.home ?? null;
		entryAt = performance.now();
		return { ok: true, user: body.user };
	} catch {
		return { ok: false, error: "network" };
	}
}

/** 접속할 때 함께 받은 홈 데이터. 한 번만, 받은 직후에만 준다. */
export function takeEntryHome(): HomeView | null {
	const home = isEntryFresh() ? entryHome : null;
	entryHome = null;
	return home;
}

let knownAccount: AccountView | null = null;
let lastCheckBroken = false;

/** 마지막 로그인 확인이 서버·네트워크 문제로 끝났는지. 로그인이 풀린 것과 안내가 다르다 */
export const isServerUnreachable = (): boolean => lastCheckBroken;

/** session loader 용. 받은 값을 기억해 두고 다음 일시적 오류 때 쓴다. withHome 은 이어서 홈을 그릴 때 켠다(처음 열 때만 쓰인다). */
export async function loadAccount(withHome = false): Promise<AccountView | null> {
	// 첫 화면에서 홈으로 바로 옮겨 온 경우. 방금 확인했고 홈 데이터도 아직 안 썼다.
	if (knownAccount && entryHome && isEntryFresh()) return knownAccount;
	const result = await (entering ? fetchMe() : (entering = enter(withHome)));
	lastCheckBroken = !result.ok && result.error !== "unauthorized";
	knownAccount = accountAfter(result, knownAccount);
	return knownAccount;
}

/** 직접 나간 사람은 다시 로그인해도 보던 화면이나 고른 쪽, 공유하려던 친구로 돌아가지 않는다 */
function leave(): void {
	knownAccount = null;
	entryHome = null;
	forgetReturnPath();
	forgetPick();
	forgetShare();
}

/** 이름 저장에 성공하면 기억한 값도 바꾼다. 바로 뒤 revalidate 가 실패해도 새 이름이 보이게. */
export function rememberDisplayName(displayName: string): void {
	if (knownAccount) knownAccount = { ...knownAccount, displayName };
}

export async function logout(): Promise<void> {
	leave();
	await oneTabAtATime(() => fetch("/auth/logout", { method: "POST", credentials: "same-origin" })).catch(() => undefined);
}

export type JoinResult = { ok: true; next: string } | { ok: false; error: string };

/** 가입(POST /auth/join). 401 은 가입 쿠키가 만료된 것이라 세션 갱신을 거치지 않는다. */
export type JoinConsent = { over14: boolean; agreePrivacy: boolean; agreeTransfer: boolean };

export async function join(displayName: string, consent: JoinConsent): Promise<JoinResult> {
	try {
		const res = await fetch("/auth/join", {
			method: "POST",
			credentials: "same-origin",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ displayName, ...consent }),
		});
		const body = (await res.json()) as Partial<{ next: string; error: string }>;
		if (res.ok && body.next) return { ok: true, next: body.next };
		return { ok: false, error: body.error ?? "server" };
	} catch {
		return { ok: false, error: "network" };
	}
}

/** 탈퇴. 서버가 소셜 연결을 해제하고 데이터를 지운다. 성공하면 true(네트워크 오류는 false). */
export async function withdraw(): Promise<boolean> {
	try {
		const ok = (await apiFetch("/auth/withdraw", { method: "POST" })).ok;
		if (ok) leave();
		return ok;
	} catch {
		return false;
	}
}
