// 하루 요약의 재예측(운영 설계 문서 13절, 순수 함수). 기준값은 config.ts REFORECAST.
// 증가율은 최근 며칠 하루 참여자의 평균 증가 배율로 본다. 데이터가 하루뿐이면 그대로 유지된다고 본다.

import { REFORECAST } from "./config.ts";

export interface DayParticipants {
	judgeDate: string;
	participants: number;
}

export interface ReforecastInput {
	/** 판정일 오름차순. 마지막이 어제(가장 최근 확정된 날) */
	history: readonly DayParticipants[];
	/** 오늘 포함 시즌 남은 날 수 */
	daysLeft: number;
	/** 어제 하루 AI 비용(USD) */
	aiCostYesterday: number;
	/** 지금까지 쓴 AI 비용(USD) */
	aiSpentUsd: number;
}

export interface Reforecast {
	scenario: string;
	/** 하루 증가 배율(1.1 = 하루 10% 증가). 계산할 수 없으면 null */
	dailyGrowth: number | null;
	/** 남은 기간 하루 참여자 최대 예상 */
	peakParticipants: number;
	/** 참여자 1명당 AI 비용(USD) */
	aiCostPerParticipant: number | null;
	aiProjectedTotalUsd: number;
	decisions: string[];
}

export function scenarioOf(participants: number): string {
	return REFORECAST.SCENARIOS.find((s) => participants <= s.maxParticipants)?.name ?? "D";
}

export function reforecast(input: ReforecastInput): Reforecast {
	const last = input.history.at(-1)?.participants ?? 0;
	const growth = dailyGrowth(input.history);
	const g = growth ?? 1;
	// 오늘(1일 뒤)부터 남은 날까지
	const projected = Array.from({ length: input.daysLeft }, (_, i) => last * g ** (i + 1));
	const peak = Math.round(Math.max(last, ...projected));
	const perPerson = last > 0 ? input.aiCostYesterday / last : null;
	const remainingCost = perPerson === null ? 0 : projected.reduce((s, p) => s + p * perPerson, 0);
	const total = input.aiSpentUsd + remainingCost;

	const decisions: string[] = [];
	const soon = projected.slice(0, REFORECAST.PAID_SWITCH_LOOKAHEAD_DAYS);
	if (Math.max(last, ...soon) >= REFORECAST.PAID_SWITCH_PARTICIPANTS) {
		decisions.push(
			`Workers Paid 전환: ${REFORECAST.PAID_SWITCH_LOOKAHEAD_DAYS}일 안에 하루 참여자 ${REFORECAST.PAID_SWITCH_PARTICIPANTS.toLocaleString("en-US")}명 예상`,
		);
	}
	const budgetLine = REFORECAST.AI_BUDGET_USD * REFORECAST.AI_BUDGET_ALERT_RATIO;
	if (total >= budgetLine) {
		decisions.push(`예산 증액 또는 AI_DAILY_CAP 하향: AI 예상 총비용 $${total.toFixed(2)} ≥ $${budgetLine.toFixed(2)}`);
	}
	if (scenarioOf(peak) === "D") decisions.push("D 대비: Paid 전환, 상한 재점검, 대기 강화");

	return {
		scenario: scenarioOf(last),
		dailyGrowth: growth,
		peakParticipants: peak,
		aiCostPerParticipant: perPerson,
		aiProjectedTotalUsd: total,
		decisions,
	};
}

/** 최근 GROWTH_DAYS 일의 평균 하루 증가 배율. 0 명인 날이 끼면 계산하지 않는다. */
export function dailyGrowth(history: readonly DayParticipants[]): number | null {
	const recent = history.slice(-(REFORECAST.GROWTH_DAYS + 1));
	if (recent.length < 2) return null;
	const first = recent[0]!.participants;
	const last = recent.at(-1)!.participants;
	if (first <= 0 || last <= 0) return null;
	return (last / first) ** (1 / (recent.length - 1));
}
