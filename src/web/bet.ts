/**
 * 베팅 API 클라이언트와 화면 표기
 * - POST /api/bets — 걸기, 마감 전이면 바꾸기
 * - GET /api/bets/mine — 내 목표에 건 베팅
 */
import type { BetPick, BetsOnMe, PlacedBet } from "../shared/bet.ts";
import { addDays, daysBetween } from "../shared/day.ts";
import { monthDay } from "./format.ts";
import { apiFetch } from "./session.ts";

export type BetCounts = Record<BetPick, number>;

export type PlaceBetResult = { ok: true; placed: PlacedBet } | { ok: false; error: string };

export async function placeBet(shareId: string, pick: BetPick): Promise<PlaceBetResult> {
	try {
		const res = await apiFetch("/api/bets", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ shareId, pick }),
		});
		const body = (await res.json().catch(() => ({}))) as Partial<PlacedBet> & { error?: string };
		if (res.ok && body.bet && body.betCounts) return { ok: true, placed: { bet: body.bet, betCounts: body.betCounts } };
		return { ok: false, error: body.error ?? "server" };
	} catch {
		return { ok: false, error: "network" };
	}
}

export type BetsOnMeResult = { ok: true; bets: BetsOnMe } | { ok: false; error: string };

export async function fetchBetsOnMe(): Promise<BetsOnMeResult> {
	try {
		const res = await apiFetch("/api/bets/mine");
		const body = (await res.json().catch(() => ({}))) as Partial<BetsOnMe> & { error?: string };
		if (res.ok && body.counts && body.bets) return { ok: true, bets: { counts: body.counts, bets: body.bets } };
		return { ok: false, error: body.error ?? "server" };
	} catch {
		return { ok: false, error: "network" };
	}
}

/** 걸지 못했을 때의 안내. 로그인(unauthorized)과 마감(bet_closed)은 화면이 따로 처리한다. */
export function betErrorMessage(error: string): string {
	switch (error) {
		case "own_goal":
			return "내 목표에는 걸 수 없어요.";
		case "bet_closed":
			return "베팅이 마감됐어요.";
		case "not_found":
			return "이 목표는 이제 없어요.";
		default:
			return "걸지 못했어요. 잠시 뒤 다시 시도해 주세요.";
	}
}

/** 베팅 기간인지(서버가 준 오늘 판정일 기준). 마감일이 없으면(참여 1일) 베팅이 없다. */
export function isBetOpen(today: string, betDeadlineDate: string | null): boolean {
	return betDeadlineDate !== null && today <= betDeadlineDate;
}

/** 마감 시각 표기. 마감일의 판정 시각은 다음 날 새벽 4시다. "12/27 새벽 4시" */
export function betDeadlineText(betDeadlineDate: string): string {
	return `${monthDay(addDays(betDeadlineDate, 1))} 새벽 4시`;
}

/** 마감일이 참여 몇 일째인지 */
export function betDeadlineDayNumber(startDate: string, betDeadlineDate: string): number {
	return daysBetween(startDate, betDeadlineDate) + 1;
}

/** 성공·실패 비율(%). 합이 100 이 되게 성공 쪽을 반올림하고 나머지를 실패로. 아무도 안 걸었으면 0·0. */
export function betPercents(counts: BetCounts): BetCounts {
	const total = counts.success + counts.fail;
	if (total === 0) return { success: 0, fail: 0 };
	const success = Math.round((counts.success / total) * 100);
	return { success, fail: 100 - success };
}

/** 베팅 마감 안내(나한테 건 베팅 화면·홈 베팅 팝업). 마감 판단은 서버가 준 오늘 판정일로 한다. */
export function betDeadlineNotice(today: string, startDate: string, betDeadlineDate: string | null): { title: string; text: string } {
	if (betDeadlineDate === null) return { title: "베팅이 없어요", text: "참여 기간이 하루라 베팅을 받지 않아요." };
	const day = betDeadlineDayNumber(startDate, betDeadlineDate);
	const at = betDeadlineText(betDeadlineDate);
	if (isBetOpen(today, betDeadlineDate)) {
		return { title: `베팅은 ${at}에 마감돼요`, text: `내 ${day}일째 판정까지 친구들이 걸거나 바꿀 수 있어요.` };
	}
	return { title: "베팅은 마감됐어요", text: `내 ${day}일째 판정(${at})까지만 걸 수 있었어요.` };
}
