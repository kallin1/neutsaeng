/**
 * 로컬 개발용 AI 문구 API 클라이언트(/api/dev/*). 개발 서버(import.meta.env.DEV)에서만 부른다.
 * 실패하면 null — 화면은 예시 문구를 그대로 보여준다.
 * TODO: 로그인이 병합되면 /api/copy 로 바꾼다.
 */

export interface CopyView {
	kind: "praise" | "roast";
	text: string;
	meme?: { memeId: string; top?: string; bottom?: string };
	/** ai: 방금 생성 / spare: 사전 생성 / common: 공용 문구 */
	source: "ai" | "spare" | "common";
	reason?: string;
}

export const devCopyEnabled = import.meta.env.DEV;

async function post<T>(path: string, body: unknown): Promise<T | null> {
	if (!devCopyEnabled) return null;
	try {
		const res = await fetch(path, {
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

/** 오늘 체크 → 오늘 칭찬 */
export async function fetchTodayCopy(goal: string, note: string): Promise<CopyView | null> {
	const r = await post<{ copy: CopyView | null }>("/api/dev/copy/today", { goal, note });
	return r?.copy ?? null;
}

/** 어제 실패로 치고 → 어제 돌려까기 */
export async function fetchRoastCopy(goal: string): Promise<CopyView | null> {
	const r = await post<{ copy: CopyView | null }>("/api/dev/copy/roast", { goal });
	return r?.copy ?? null;
}

export interface DevResult {
	label: string;
	detail: string;
}

/** 사전 생성 1회 실행 */
export async function runDevPregen(goal: string): Promise<DevResult> {
	const r = await post<{ metrics: { processed: number; succeeded: number; failed: number; aiCalls: number } }>(
		"/api/dev/pregen",
		{ goal },
	);
	if (!r) return { label: "사전 생성 실패", detail: "서버 응답 없음" };
	const m = r.metrics;
	return { label: "사전 생성 실행", detail: `처리 ${m.processed} · 성공 ${m.succeeded} · 실패 ${m.failed} · 호출 ${m.aiCalls}` };
}

/** 개발용 사용자 기록 초기화 */
export async function resetDev(): Promise<DevResult> {
	const r = await post<{ ok: boolean }>("/api/dev/reset", {});
	return r ? { label: "초기화", detail: "개발용 기록을 지웠어요" } : { label: "초기화 실패", detail: "서버 응답 없음" };
}

const SOURCE_LABEL: Record<CopyView["source"], string> = { ai: "AI 생성", spare: "사전 생성", common: "공용 문구" };

/** DEV 패널에 보여줄 출처 설명 */
export function describeCopy(c: CopyView): DevResult {
	return { label: `${c.kind === "praise" ? "칭찬" : "돌려까기"} · ${SOURCE_LABEL[c.source]}`, detail: c.reason ? `대체 이유: ${c.reason}` : c.text };
}

/** 짤 자막을 카드 칸 형태로(둘 다 비면 없음) */
export function memeOf(c: CopyView): { top: string; bottom: string } | undefined {
	if (!c.meme || (!c.meme.top && !c.meme.bottom)) return undefined;
	return { top: c.meme.top ?? "", bottom: c.meme.bottom ?? "" };
}
