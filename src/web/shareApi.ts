/**
 * 공유 링크 API 클라이언트
 * - GET /api/share — 내 공유 링크
 * - GET /api/share/:id — 공유 페이지 데이터
 * - POST /api/share/:id/view — 링크를 연 기록 남기기
 */
import type { MyBetOnShare, MyShareLink, ShareView } from "../shared/share.ts";
import { apiFetch } from "./session.ts";

export type ShareResult = { ok: true; share: ShareView } | { ok: false; error: string };

/**
 * 공유 페이지 데이터. 로그인 없이 열리는 API 라 세션을 미리 갱신하지 않는다.
 * 열 때마다 갱신하면 리프레시 토큰이 매번 회전해, 탭 두 개가 동시에 열릴 때 진 쪽이 세션 쿠키를 지운다.
 */
export async function fetchShare(shareId: string): Promise<ShareResult> {
	try {
		const res = await fetch(`/api/share/${encodeURIComponent(shareId)}`, { credentials: "same-origin" });
		const body = (await res.json()) as Partial<ShareView> & { error?: string };
		if (res.ok && body.goal && body.today) return { ok: true, share: body as ShareView };
		return { ok: false, error: body.error ?? "server" };
	} catch {
		return { ok: false, error: "network" };
	}
}

/** 링크를 연 기록을 남기고 내 베팅을 받는다. 로그인 안 했거나 실패하면 null(베팅은 걸 때 다시 확인한다). */
export async function recordShareView(shareId: string): Promise<MyBetOnShare | null> {
	try {
		const res = await apiFetch(`/api/share/${encodeURIComponent(shareId)}/view`, { method: "POST" });
		if (!res.ok) return null;
		const body = (await res.json()) as Partial<MyBetOnShare>;
		return { myBet: body.myBet ?? null, goalChanged: body.goalChanged === true };
	} catch {
		return null;
	}
}

export type MyShareLinkResult = { ok: true; url: string } | { ok: false; error: string };

/** 내 공유 링크 주소(목표를 등록할 때 만들어진다). 목표가 없으면 no_goal. */
export async function fetchMyShareLink(origin: string): Promise<MyShareLinkResult> {
	try {
		const res = await apiFetch("/api/share");
		const body = (await res.json()) as Partial<MyShareLink> & { error?: string };
		if (res.ok && body.shareId) return { ok: true, url: shareUrl(origin, body.shareId) };
		return { ok: false, error: body.error ?? "server" };
	} catch {
		return { ok: false, error: "network" };
	}
}

export function shareUrl(origin: string, shareId: string): string {
	return `${origin}/s/${shareId}`;
}

export type ShareOutcome = "shared" | "copied" | "cancelled" | "failed";

/** navigator 중 공유에 쓰는 부분(테스트에서 바꿔 넣는다) */
export interface ShareTarget {
	share?: (data: ShareData) => Promise<void>;
	clipboard?: { writeText: (text: string) => Promise<void> };
}

/**
 * 휴대폰·태블릿은 공유 시트를 열고, PC 는 링크를 복사한다. 공유 시트가 없거나 막히면 복사한다.
 * 사용자가 공유 시트를 닫으면 cancelled.
 */
export async function shareLink(
	data: { text: string; url: string },
	nav: ShareTarget = navigator,
	touch = isTouchDevice(),
): Promise<ShareOutcome> {
	if (touch && nav.share) {
		try {
			await nav.share(data);
			return "shared";
		} catch (e) {
			if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
		}
	}
	if (!nav.clipboard) return "failed";
	try {
		await nav.clipboard.writeText(data.url);
		return "copied";
	} catch {
		return "failed";
	}
}

/** PC 브라우저도 navigator.share 가 있어 그것만으로는 못 가른다. 주 입력이 손가락이면 휴대폰·태블릿으로 본다. */
function isTouchDevice(): boolean {
	return typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
}
