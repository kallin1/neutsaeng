/**
 * 문구 API 클라이언트. POST /api/copy(세션 사용자). 로그인 전이거나 실패하면 null — 화면은 공용 문구를 보여준다.
 */
import { apiFetch } from "./session.ts";

export interface CopyView {
	kind: "praise" | "roast";
	text: string;
	meme?: { memeId: string; top?: string; bottom?: string };
	/** ai: 방금 생성 / spare: 사전 생성 / common: 공용 문구 */
	source: "ai" | "spare" | "common";
	reason?: string;
	/** 한 줄 기록이 있는 AI 칭찬의 스타일. note: 기록 중심 / meme: 기록 대신 밈 */
	style?: "note" | "meme";
}

/**
 * 화면이 문구를 기다리는 최대 시간. 서버는 AI 를 5초에 끊고(REALTIME_TIMEOUT_MS) 사전 생성·공용 문구로 바꿔 주며,
 * 동시 요청은 최대 6초 기다린다. 이보다 늦으면 서버나 네트워크가 멈춘 것이라 공용 문구로 공개한다.
 */
export const COPY_WAIT_MS = 10_000;

/** 늦으면 null(화면은 공용 문구). 요청 자체는 끊지 않는다(서버가 저장까지 마치게) */
export function withinWait<T>(promise: Promise<T | null>, ms = COPY_WAIT_MS): Promise<T | null> {
	return new Promise((resolve) => {
		const timer = setTimeout(() => resolve(null), ms);
		promise.then(
			(v) => {
				clearTimeout(timer);
				resolve(v);
			},
			() => {
				clearTimeout(timer);
				resolve(null);
			},
		);
	});
}

async function post<T>(path: string, body: unknown): Promise<T | null> {
	try {
		// 액세스 토큰이 만료됐으면 세션을 갱신하고 다시 보낸다.
		const res = await apiFetch(path, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify(body),
		});
		if (!res.ok) return null;
		return (await res.json()) as T;
	} catch {
		return null;
	}
}

/** 오늘 칭찬 */
export async function fetchTodayCopy(): Promise<CopyView | null> {
	const r = await withinWait(post<{ copy: CopyView | null }>("/api/copy", {}));
	return r?.copy ?? null;
}

/** 어제 돌려까기. 판정일은 서버가 준 어제 값을 넘긴다(서버가 다시 확인한다) */
export async function fetchYesterdayCopy(judgeDate: string): Promise<CopyView | null> {
	const r = await withinWait(post<{ copy: CopyView | null }>("/api/copy", { judgeDate }));
	return r?.copy ?? null;
}

/** 짤 자막을 카드 칸 형태로(둘 다 비면 없음) */
export function memeOf(c: CopyView): { top: string; bottom: string } | undefined {
	if (!c.meme || (!c.meme.top && !c.meme.bottom)) return undefined;
	return { top: c.meme.top ?? "", bottom: c.meme.bottom ?? "" };
}
