/**
 * 베팅 API 클라이언트와 화면 표기
 * - POST /api/bets — 걸기, 마감 전이면 바꾸기
 * - GET /api/bets/mine — 내 목표에 건 베팅
 */
import { BET_RATE, type BetPick, type BetsOnMe, type PlacedBet } from "../shared/bet.ts";
import { addDays, daysBetween } from "../shared/day.ts";
import { seasonPassDays } from "../shared/season.ts";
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

/** 마감 시각 표기. 마감일의 판정 시각은 다음 날 새벽 4시다. "12/27 새벽 4시" */
export function betDeadlineText(betDeadlineDate: string): string {
	return `${monthDay(addDays(betDeadlineDate, 1))} 새벽 4시`;
}

/** 마감일이 참여 몇 일째인지 */
export function betDeadlineDayNumber(startDate: string, betDeadlineDate: string): number {
	return daysBetween(startDate, betDeadlineDate) + 1;
}

/** 베팅 기준. "참여일의 2/3 기준 - 6일 중 4일" */
export function betRuleText(joinedDays: number): string {
	return `참여일의 ${BET_RATE} 기준 - ${joinedDays}일 중 ${seasonPassDays(joinedDays)}일`;
}

/** 베팅 기준을 2/3로 바꾼 시각. 새 기준을 배포하는 시각과 맞춘다 */
export const BET_RULE_CHANGED_AT = Date.parse("2026-12-27T04:00:00+09:00");

/** 기준이 바뀌기 전에 건 베팅인지. at 은 마지막으로 걸거나 바꾼 시각 */
export function isBetBeforeRuleChange(at: number | null): boolean {
	return at !== null && at < BET_RULE_CHANGED_AT;
}

/** 공유 화면의 제목. 건 친구가 몇 명인지 */
export function bettorsTitle(counts: BetCounts, open: boolean): string {
	const total = counts.success + counts.fail;
	if (total > 0) return `친구 ${total}명이 걸었어요`;
	return open ? "아직 아무도 안 걸었어요" : "아무도 안 걸었어요";
}

/** 나한테 건 베팅의 제목(홈 베팅 모달, 나한테 건 베팅 화면) */
export function betsOnMeTitle(counts: BetCounts, open: boolean): string {
	if (counts.success + counts.fail > 0) return "친구들은 내가 이만큼 할 거래요";
	return open ? "친구들은 내가 얼마나 할 거래요?" : "친구들의 베팅";
}

/** 홈 패널의 한 문장 "3명 중 2명이 4일 이상 한다에 걸었어요". 말하는 쪽의 사람 수(count)와 betPhrase 를 강조할 수 있게 나눠 준다. 양쪽 다 있으면 이상 쪽을 말하고, 아무도 안 걸었으면 null */
export function betSummary(counts: BetCounts): { before: string; count: string; middle: string; pick: BetPick; after: string } | null {
	const total = counts.success + counts.fail;
	if (total === 0) return null;
	const pick = counts.success > 0 ? "success" : "fail";
	const after = "에 걸었어요";
	if (total === 1) return { before: "", count: "1명", middle: "이 ", pick, after };
	if (counts[pick] === total) return { before: "", count: `${total}명`, middle: " 모두 ", pick, after };
	return { before: `${total}명 중 `, count: `${counts.success}명`, middle: "이 ", pick, after };
}

/** 두 쪽의 비율(%). 합이 100 이 되게 이상 쪽을 반올림하고 나머지를 미만으로. 아무도 안 걸었으면 둘 다 0 */
export function betPercents(counts: BetCounts): BetCounts {
	const total = counts.success + counts.fail;
	if (total === 0) return { success: 0, fail: 0 };
	const success = Math.round((counts.success / total) * 100);
	return { success, fail: 100 - success };
}

/** 베팅 마감 안내(나한테 건 베팅 화면, 홈 베팅 팝업). open 은 isBetOpen 의 답 */
export function betDeadlineNotice(input: { open: boolean; today: string; startDate: string; betDeadlineDate: string | null }): { title: string; text: string } {
	const { open, today, startDate, betDeadlineDate } = input;
	if (betDeadlineDate === null) return { title: "베팅이 없어요", text: "참여 기간이 하루라 베팅을 받지 않아요." };
	const day = betDeadlineDayNumber(startDate, betDeadlineDate);
	const at = betDeadlineText(betDeadlineDate);
	if (open) {
		return { title: `베팅은 ${at}에 마감돼요`, text: `내 ${day}일째 판정까지 친구들이 걸거나 바꿀 수 있어요.` };
	}
	// 마감일보다 일찍 닫혔다. 이상인지 미만인지는 1/1 전에 말하지 않는다
	if (today <= betDeadlineDate) return { title: "베팅은 마감됐어요", text: "결과는 1/1에 확인하세요." };
	return { title: "베팅은 마감됐어요", text: `내 ${day}일째 판정(${at})까지만 걸 수 있었어요.` };
}
