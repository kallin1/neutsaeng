// 감시 지표 → 알림 판단(순수 함수). 기준값은 config.ts, 근거는 운영 설계 문서 7·9절.
// 알림 1·2(서비스 다운·판정 안 됨)는 UptimeRobot 이 맡는다. 8(D1 한도)·9(OpenAI 예산)는 키가 등록돼 있을 때만 판단한다.

import {
	AI_CAP_RATIO,
	AI_FAIL,
	CHECK_5XX_MIN,
	D1_QUOTA,
	FRONTEND_ERRORS_MIN,
	HTTP_5XX,
	OPENAI_BUDGET_RATIO,
	REFORECAST,
	WINDOW_MINUTES,
	WORKER_QUOTA,
} from "./config.ts";
import type { AiStats, RequestStats } from "./queries.ts";
import type { D1Usage } from "./usage.ts";

export type AlertKey = "check_5xx" | "http_5xx" | "ai_fail" | "ai_cap" | "worker_quota" | "frontend_errors" | "monitor_query"
	| "d1_quota" | "openai_budget" | "usage_query";

export interface AlertCheck {
	key: AlertKey;
	firing: boolean;
	/** 알림 제목(설계 문서 9절 번호 포함) */
	title: string;
	/** 지금 숫자. 울릴 때 보여준다. */
	detail: string[];
	/** 할 일(설계 문서 10절) */
	action: string;
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

/** 알림 3: 체크 저장 실패는 복구할 수 없어 적은 건수에도 울린다. */
export function checkFailures(req: RequestStats): AlertCheck {
	return {
		key: "check_5xx",
		firing: req.check5xx >= CHECK_5XX_MIN,
		title: "3 체크 저장 실패",
		detail: [`최근 ${WINDOW_MINUTES}분 /api/check 5xx ${req.check5xx}건 (기준 ${CHECK_5XX_MIN}건 이상)`],
		action: "D1 상태·오류 종류 확인. 배포 직후면 롤백, 한도 문제면 Paid 전환",
	};
}

/** 알림 4: 요청이 적을 때 1건이 큰 비율이 되어 오탐하지 않도록 최소 요청 수를 둔다. */
export function httpErrors(req: RequestStats): AlertCheck {
	const ratio = req.total > 0 ? req.errors5xx / req.total : 0;
	const top = req.errorsByRoute
		.slice(0, 5)
		.map((r) => `${r.route} ${r.n}`)
		.join(", ");
	return {
		key: "http_5xx",
		firing: req.total >= HTTP_5XX.MIN_REQUESTS && ratio > HTTP_5XX.RATIO,
		title: "4 5xx 증가",
		detail: [
			`최근 ${WINDOW_MINUTES}분 ${req.errors5xx}/${req.total}건 = ${pct(ratio)} (기준 ${HTTP_5XX.MIN_REQUESTS}건 이상 · ${pct(HTTP_5XX.RATIO)} 초과)`,
			...(top ? [`경로별: ${top}`] : []),
		],
		action: "경로·마지막 배포 확인. 롤백. 로그인 경로면 다른 로그인 안내",
	};
}

/** 알림 5: 일시 오류는 대체 문구로 흡수되므로 구간 전체 비율로 본다. */
export function aiFailures(ai: AiStats): AlertCheck {
	const ratio = ai.calls > 0 ? ai.failures / ai.calls : 0;
	const outcomes = Object.entries(ai.byOutcome)
		.map(([k, n]) => `${k} ${n}`)
		.join(", ");
	return {
		key: "ai_fail",
		firing: ai.calls >= AI_FAIL.MIN_CALLS && ratio > AI_FAIL.RATIO,
		title: "5 AI 실패 증가",
		detail: [
			`최근 ${WINDOW_MINUTES}분 타임아웃+오류 ${ai.failures}/${ai.calls}회 = ${pct(ratio)} (기준 ${AI_FAIL.MIN_CALLS}회 이상 · ${pct(AI_FAIL.RATIO)} 초과)`,
			...(outcomes ? [`결과별: ${outcomes}`] : []),
		],
		action: "OpenAI 상태 확인. 30분 이상 이어지면 AI_DAILY_CAP 을 0 으로 낮춰 AI 끄기",
	};
}

/** 알림 6: 오늘(판정일) 호출 수가 상한에 가까워짐. 상한이 0 이면(끔) 판단하지 않는다. */
export function aiCap(used: number, cap: number): AlertCheck {
	const ratio = cap > 0 ? used / cap : 0;
	return {
		key: "ai_cap",
		firing: cap > 0 && ratio >= AI_CAP_RATIO,
		title: "6 AI 하루 상한 근접",
		detail: [`오늘 AI 호출 ${used}/${cap}회 = ${pct(ratio)} (기준 ${pct(AI_CAP_RATIO)})`],
		action: "호출 추이 확인. 정상 증가면 AI_DAILY_CAP 상향 검토, 비정상이면 반복 호출·요청 제한 확인",
	};
}

export interface QuotaUsage {
	/** 한도 초기화(UTC 0시 = 한국 09시)부터 지금까지 */
	usedNow: number;
	/** 한국 09~18시 구간. 18시 전이면 null */
	usedBy18: number | null;
}

/**
 * 알림 7: 18시 사용률로 하루 끝 사용량을 미리 본다(사람이 몰리는 23~04시가 한도 하루의 끝이라
 * 단순 80% 알림은 대응할 시간이 없을 때 울린다). 18시 구간 값은 하루 내내 같아서 18시 뒤에도 계속 같은 판단이 나온다.
 */
export function workerQuota(q: QuotaUsage, d1Auto = false): AlertCheck {
	const nowRatio = q.usedNow / WORKER_QUOTA.DAILY_LIMIT;
	const earlyRatio = q.usedBy18 === null ? null : q.usedBy18 / WORKER_QUOTA.DAILY_LIMIT;
	const early = earlyRatio !== null && earlyRatio >= WORKER_QUOTA.EARLY_RATIO;
	const hard = nowRatio >= WORKER_QUOTA.HARD_RATIO;
	return {
		key: "worker_quota",
		firing: early || hard,
		title: "7 Worker 무료 한도",
		detail: [
			`지금까지 ${q.usedNow.toLocaleString("en-US")}/${WORKER_QUOTA.DAILY_LIMIT.toLocaleString("en-US")} = ${pct(nowRatio)} (기준 ${pct(WORKER_QUOTA.HARD_RATIO)})`,
			earlyRatio === null
				? `${WORKER_QUOTA.CHECK_HOUR_KST}시 판단 전`
				: `${WORKER_QUOTA.CHECK_HOUR_KST}시까지 ${pct(earlyRatio)} (기준 ${pct(WORKER_QUOTA.EARLY_RATIO)} — 하루 끝 80% 예상 신호)`,
			...(d1Auto ? [] : ["D1 읽기·쓰기 사용률도 대시보드에서 확인(알림 8)"]),
		],
		action: "Workers Paid 전환(30분 안). 한도 초기화는 한국 09시",
	};
}

/** 알림 10: 서버 지표로는 안 보이는 화면 오류. */
export function frontendErrors(count: number): AlertCheck {
	return {
		key: "frontend_errors",
		firing: count >= FRONTEND_ERRORS_MIN,
		title: "10 프론트 오류 증가",
		detail: [`최근 ${WINDOW_MINUTES}분 ${count}건 (기준 ${FRONTEND_ERRORS_MIN}건 이상)`],
		action: "화면·버전 확인. 배포 직후면 롤백",
	};
}

/** 감시 자체: 지표를 못 읽으면 위 알림이 조용해지므로 따로 알린다. */
export function monitorQuery(error: string | null): AlertCheck {
	return {
		key: "monitor_query",
		firing: error !== null,
		title: "감시 지표 조회 실패",
		detail: error ? [error, "이 동안 알림 3·4·5·7·10 은 판단하지 못한다"] : [],
		action: "ANALYTICS 바인딩·데이터셋 확인. Cloudflare 대시보드로 직접 확인",
	};
}

export interface D1QuotaUsage {
	/** 한도 초기화(UTC 0시 = 한국 09시)부터 지금까지 */
	usedNow: D1Usage;
	/** 한국 09~18시 구간. 18시 전이면 null */
	usedBy18: D1Usage | null;
}

/** 읽기·쓰기 행 중 한도에 더 가까운 쪽의 비율 */
export function d1Ratio(u: D1Usage): number {
	return Math.max(u.rowsRead / D1_QUOTA.ROWS_READ_PER_DAY, u.rowsWritten / D1_QUOTA.ROWS_WRITTEN_PER_DAY);
}

/** 알림 8: 알림 7 과 같은 방식. D1 은 한도를 넘으면 초기화까지 쿼리가 실패해 체크 저장이 막힌다. */
export function d1Quota(q: D1QuotaUsage): AlertCheck {
	const nowRatio = d1Ratio(q.usedNow);
	const earlyRatio = q.usedBy18 === null ? null : d1Ratio(q.usedBy18);
	const early = earlyRatio !== null && earlyRatio >= D1_QUOTA.EARLY_RATIO;
	const hard = nowRatio >= D1_QUOTA.HARD_RATIO;
	const n = (x: number) => x.toLocaleString("en-US");
	return {
		key: "d1_quota",
		firing: early || hard,
		title: "8 D1 무료 한도",
		detail: [
			`읽기 ${n(q.usedNow.rowsRead)}/${n(D1_QUOTA.ROWS_READ_PER_DAY)}행 · 쓰기 ${n(q.usedNow.rowsWritten)}/${n(D1_QUOTA.ROWS_WRITTEN_PER_DAY)}행 = ${pct(nowRatio)} (기준 ${pct(D1_QUOTA.HARD_RATIO)})`,
			earlyRatio === null
				? `${WORKER_QUOTA.CHECK_HOUR_KST}시 판단 전`
				: `${WORKER_QUOTA.CHECK_HOUR_KST}시까지 ${pct(earlyRatio)} (기준 ${pct(D1_QUOTA.EARLY_RATIO)} — 하루 끝 80% 예상 신호)`,
		],
		action: "Workers Paid 전환(D1 한도도 같이 풀림). 읽기가 많으면 비싼 쿼리 확인: npx cf d1 insights queries. 초기화는 한국 09시",
	};
}

/** 알림 9: 이번 달 실제 청구 비용. 예산이 호출을 막지 않으면 AI_DAILY_CAP 이 유일한 차단 장치다. */
export function openAiBudget(spentUsd: number, projectScoped: boolean): AlertCheck {
	const budget = REFORECAST.AI_BUDGET_USD;
	const ratio = budget > 0 ? spentUsd / budget : 0;
	return {
		key: "openai_budget",
		firing: budget > 0 && ratio >= OPENAI_BUDGET_RATIO,
		title: "9 OpenAI 예산",
		detail: [
			`이번 달 실제 비용 $${spentUsd.toFixed(2)}/$${budget} = ${pct(ratio)} (기준 ${pct(OPENAI_BUDGET_RATIO)})`,
			projectScoped ? "이 프로젝트 비용만" : "조직 전체 비용(OPENAI_PROJECT_ID 미설정)",
		],
		action: "예산 증액 또는 AI_DAILY_CAP 하향. OpenAI 대시보드에서 비용 추이 확인",
	};
}

/** 사용량 조회(알림 8·9) 자체가 실패하면 그 알림이 조용해지므로 따로 알린다. */
export function usageQuery(errors: readonly string[]): AlertCheck {
	return {
		key: "usage_query",
		firing: errors.length > 0,
		title: "사용량 조회 실패",
		detail: errors.length ? [...errors, "이 동안 해당 알림(8 D1 한도 · 9 OpenAI 예산)은 판단하지 못한다"] : [],
		action: "토큰·키가 만료됐거나 권한이 바뀌었는지 확인. 그동안 Cloudflare·OpenAI 대시보드로 직접 확인",
	};
}
