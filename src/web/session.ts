/**
 * 세션(로그인 상태) 클라이언트. 세션 토큰은 HttpOnly 쿠키라 화면에서 읽지 않고, API 응답으로만 판단한다.
 */

export interface Me {
	displayName: string;
	/** 로컬 개발용 사용자는 null */
	provider: "kakao" | "google" | null;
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

/** 탈퇴. 서버가 소셜 연결을 해제하고 데이터를 지운다. 성공하면 true(네트워크 오류는 false). */
export async function withdraw(): Promise<boolean> {
	try {
		return (await apiFetch("/auth/withdraw", { method: "POST" })).ok;
	} catch {
		return false;
	}
}
