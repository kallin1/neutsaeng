/**
 * 공유 링크 API 클라이언트
 * - GET /api/share/:id — 공유 페이지 데이터
 * - POST /api/share/:id/view — 링크를 연 기록 남기기, 보는 사람 구분
 */
import type { BetPick } from "../shared/bet.ts";
import type { MyBetOnShare, ShareView } from "../shared/share.ts";
import { inAppBrowserOf } from "./login.ts";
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

/** 공유 화면을 보는 사람. unknown: 확인하지 못함 */
export type ShareViewer = "guest" | "noGoal" | "hasGoal" | "owner" | "unknown";

export interface ShareVisit {
	viewer: ShareViewer;
	myBet: BetPick | null;
	/** 마지막으로 걸거나 바꾼 시각(epoch ms) */
	myBetAt: number | null;
	goalChanged: boolean;
	/** 내 목표를 공유할 상대의 ID. 공유할 필요가 없거나 로그인 전이면 null */
	shareTo: string | null;
}

/** 링크를 연 기록을 남기고 보는 사람이 누구인지와 내 베팅을 받는다. 실패해도 베팅은 걸 때 서버가 다시 확인한다. */
export async function recordShareView(shareId: string): Promise<ShareVisit> {
	try {
		const res = await apiFetch(`/api/share/${encodeURIComponent(shareId)}/view`, { method: "POST" });
		if (!res.ok) return { viewer: res.status === 401 ? "guest" : "unknown", myBet: null, myBetAt: null, goalChanged: false, shareTo: null };
		const body = (await res.json()) as MyBetOnShare;
		const viewer = body.isOwner ? "owner" : body.hasGoal ? "hasGoal" : "noGoal";
		return { viewer, myBet: body.myBet?.pick ?? null, myBetAt: body.myBet?.updatedAt ?? null, goalChanged: body.goalChanged, shareTo: body.shareTo };
	} catch {
		return { viewer: "unknown", myBet: null, myBetAt: null, goalChanged: false, shareTo: null };
	}
}

/** 아직 늦생을 시작하지 않은 사람 */
export function canStart(viewer: ShareViewer): boolean {
	return viewer === "guest" || viewer === "noGoal";
}

/** 시즌이 끝나 남은 날이 없으면 서버가 목표 등록을 거절하므로 시작 버튼을 보이지 않는다 */
export function startDaysLeft(viewer: ShareViewer, daysLeft: number): number | null {
	return canStart(viewer) && daysLeft > 0 ? daysLeft : null;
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

/** 이미지 공유 결과. preview 는 길게 눌러 저장할 이미지를 보여 주고, download 는 내려받는다 */
export type ImageShareOutcome = "shared" | "cancelled" | "preview" | "download";

/** navigator 중 파일 공유에 쓰는 부분(테스트에서 바꿔 넣는다) */
export interface ImageShareTarget {
	share?: (data: ShareData) => Promise<void>;
	canShare?: (data?: ShareData) => boolean;
}

/** 이미지를 만들기 전에 작은 파일로 미리 물어본다 */
export function canShareFiles(nav: ImageShareTarget = navigator): boolean {
	return !!nav.share && !!nav.canShare?.({ files: [new File(["x"], "x.png", { type: "image/png" })] });
}

export function isKakaoTalk(userAgent: string = navigator.userAgent): boolean {
	return inAppBrowserOf(userAgent) === "kakaotalk";
}

/** 카카오톡에서 파일 공유가 안 되면 길게 눌러 저장하는 것도 안 돼서 외부 브라우저로 연다 */
export function needsExternalBrowser(userAgent: string = navigator.userAgent, nav: ImageShareTarget = navigator): boolean {
	return isKakaoTalk(userAgent) && !canShareFiles(nav);
}

/**
 * 휴대폰과 태블릿은 이미지 파일로 공유 시트를 연다. 파일 공유가 안 되거나 막히면 휴대폰은 preview, PC 는 download.
 * share 는 누른 그 자리에서 부른다(iOS 는 누른 뒤 기다리면 막는다). 글이나 링크를 섞으면 iOS 에서 깨져 파일만 보낸다
 */
export async function shareImage(file: File, nav: ImageShareTarget = navigator, touch = isTouchDevice()): Promise<ImageShareOutcome> {
	const fallback = touch ? "preview" : "download";
	const data = { files: [file] };
	if (!touch || !nav.share || !nav.canShare?.(data)) return fallback;
	try {
		await nav.share(data);
		return "shared";
	} catch (e) {
		if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
		return fallback;
	}
}

/** PC 브라우저도 navigator.share 가 있어 그것만으로는 못 가른다. 주 입력이 손가락이면 휴대폰·태블릿으로 본다. */
function isTouchDevice(): boolean {
	return typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
}
