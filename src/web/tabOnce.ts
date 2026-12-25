/**
 * 로그인하러 갔다가 돌아올 때 쓸 값. 이 탭에만 두고, 10분 안에 한 번만 꺼낸다.
 */
export const ONCE_LIMIT_MS = 10 * 60 * 1000;

export type OnceStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** 저장소를 막은 브라우저는 접근만 해도 예외를 던진다 */
export function tabStore(): OnceStore | null {
	try {
		return window.sessionStorage;
	} catch {
		return null;
	}
}

export function putOnce(key: string, value: Record<string, unknown>, now: number, store: OnceStore | null): void {
	try {
		store?.setItem(key, JSON.stringify({ ...value, at: now }));
	} catch {
		// 저장하지 못하면 복원하지 않을 뿐이다
	}
}

export function dropOnce(key: string, store: OnceStore | null): void {
	try {
		store?.removeItem(key);
	} catch {
		// 막힌 저장소에는 남은 값도 없다
	}
}

/** 꺼내면서 지운다. 시간이 지났거나 깨진 값은 null */
export function takeOnce(key: string, now: number, store: OnceStore | null): Record<string, unknown> | null {
	try {
		const raw = store?.getItem(key);
		if (!raw) return null;
		store?.removeItem(key);
		const value: unknown = JSON.parse(raw);
		if (typeof value !== "object" || value === null) return null;
		const { at } = value as Record<string, unknown>;
		if (typeof at !== "number") return null;
		const age = now - at;
		return age >= 0 && age <= ONCE_LIMIT_MS ? (value as Record<string, unknown>) : null;
	} catch {
		return null;
	}
}
