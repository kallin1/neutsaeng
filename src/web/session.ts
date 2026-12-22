/**
 * 세션(로그인 상태) 클라이언트. 세션 토큰은 HttpOnly 쿠키라 화면에서 읽지 않고, API 응답으로만 판단한다.
 */

export interface Me {
	displayName: string;
	/** 연결된 소셜 계정이 없으면 null */
	provider: "kakao" | "google" | null;
	/** 가입한 판정일 */
	joinedDate: string;
}

let refreshing: Promise<boolean> | null = null;

/**
 * 세션 갱신. 리프레시 토큰은 한 번 쓰면 없어지므로, 여러 요청이 동시에 401 을 받아도 갱신은 한 번만 보낸다.
 */
export function refreshSession(): Promise<boolean> {
	refreshing ??= fetch("/auth/refresh", { method: "POST", credentials: "same-origin" })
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
	const send = () => fetch(path, { credentials: "same-origin", ...init });
	const res = await send();
	if (res.status !== 401 || !(await refreshSession())) return res;
	return send();
}

/** 로그인했으면 내 정보, 아니면 null(네트워크 오류 포함) */
export async function fetchMe(): Promise<Me | null> {
	try {
		const res = await apiFetch("/api/me");
		if (!res.ok) return null;
		const body = (await res.json()) as { user?: Me };
		return body.user ?? null;
	} catch {
		return null;
	}
}

export async function logout(): Promise<void> {
	await fetch("/auth/logout", { method: "POST", credentials: "same-origin" }).catch(() => undefined);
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
		return (await apiFetch("/auth/withdraw", { method: "POST" })).ok;
	} catch {
		return false;
	}
}
