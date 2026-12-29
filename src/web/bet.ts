/**
 * 베팅 API 클라이언트와 화면 표기
 * - POST /api/bets — 걸기. 한 번 걸면 바꿀 수 없다
 * - GET /api/bets/mine — 내 목표에 건 베팅
 */
import { BET_RATE, type BetPick, type BetsOnMe, isResultDecided, type PlacedBet } from "../shared/bet.ts";
import type { GoalView } from "../shared/goal.ts";
import type { HomeView } from "../shared/home.ts";
import { seasonPassDays } from "../shared/season.ts";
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
			return "결과가 확정돼 더 걸 수 없어요.";
		case "not_found":
			return "이 목표는 이제 없어요.";
		default:
			return "걸지 못했어요. 잠시 뒤 다시 시도해 주세요.";
	}
}

/** 베팅 기준. "참여일의 2/3 기준 - 6일 중 4일" */
export function betRuleText(joinedDays: number): string {
	return `참여일의 ${BET_RATE} 기준 - ${joinedDays}일 중 ${seasonPassDays(joinedDays)}일`;
}

/** 베팅 기준을 2/3로 바꾼 시각. 새 기준을 배포하는 시각과 맞춘다 */
export const BET_RULE_CHANGED_AT = Date.parse("2026-12-27T04:00:00+09:00");

/** 기준이 바뀌기 전에 건 베팅인지. at 은 건 시각 */
export function isBetBeforeRuleChange(at: number | null): boolean {
	return at !== null && at < BET_RULE_CHANGED_AT;
}

/** 건 친구가 몇 명인지(공유 화면, 친구 화면) */
export function bettorsTitle(counts: BetCounts, open: boolean): string {
	const total = counts.success + counts.fail;
	if (total > 0) return `친구 ${total}명이 걸었어요`;
	return open ? "아직 아무도 안 걸었어요" : "아무도 안 걸었어요";
}

/** 나한테 건 베팅의 제목(나한테 건 베팅 화면) */
export function betsOnMeTitle(counts: BetCounts, open: boolean): string {
	if (counts.success + counts.fail > 0) return "친구들은 내가 이만큼 할 거래요";
	return open ? "친구들은 내가 얼마나 할 거래요?" : "친구들의 베팅";
}

/** 두 쪽의 비율(%). 합이 100 이 되게 이상 쪽을 반올림하고 나머지를 미만으로. 아무도 안 걸었으면 둘 다 0 */
export function betPercents(counts: BetCounts): BetCounts {
	const total = counts.success + counts.fail;
	if (total === 0) return { success: 0, fail: 0 };
	const success = Math.round((counts.success / total) * 100);
	return { success, fail: 100 - success };
}

/** 내 목표의 결과가 정해졌는지. 오늘 남긴 결과까지 센다. 정해져도 베팅은 시즌 끝까지 받는다 */
export function isMyResultDecided(home: Pick<HomeView, "today" | "results" | "todayCheck" | "todayFailed">, goal: Pick<GoalView, "startDate" | "endDate">): boolean {
	const todayResult = home.todayCheck ? "success" : home.todayFailed ? "fail" : null;
	return isResultDecided({ ...goal, results: todayResult ? { ...home.results, [home.today]: todayResult } : home.results });
}

/** 베팅 상태 안내(나한테 건 베팅 화면). open 은 isBetOpen, decided 는 isMyResultDecided 의 답 */
export function betStatusNotice({ open, decided, joinedDays }: { open: boolean; decided: boolean; joinedDays: number }): { title: string; text: string } {
	if (joinedDays < 2) return { title: "베팅이 없어요", text: "참여 기간이 하루라 베팅을 받지 않아요." };
	if (open && !decided) return { title: "지금 걸 수 있어요", text: "시즌이 끝날 때까지 친구들이 한 번씩 걸 수 있어요." };
	// 이상인지 미만인지는 1/1 전에 말하지 않는다
	return { title: "결과 확정됨", text: open ? "1/1 새벽 4시까지 계속 걸 수 있어요." : "결과는 1/1에 확인하세요." };
}
