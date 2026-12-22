// 감시 기준값을 모두 여기 둔다. 수치를 바꿀 때는 이 파일만 고친다.
// ⚠️ 표시 = 운영 설계 문서(늦생 운영 설계, 7·9절)의 임시값. 실측·연구 뒤 확정한다.
// 근거(왜 이 값인지)는 설계 문서에 있고, 여기에는 무엇을 재는지만 적는다.

/** 알림을 판단하는 최근 구간 */
export const WINDOW_MINUTES = 30;
/** 같은 알림을 다시 보내기까지 간격(울리는 동안). 회복되면 한 번 알린다. */
export const RESEND_MINUTES = 30;
/**
 * 한 번 울리면 한도 초기화(한국 09시)나 하루 끝까지 계속 울리는 알림은 더 드물게 다시 보낸다.
 * 30분마다 보내면 새벽 내내 울린다. 할 일이 "결정"이라 한 번 보면 충분하다.
 */
export const RESEND_MINUTES_BY_ALERT: Partial<Record<string, number>> = {
	worker_quota: 6 * 60,
	ai_cap: 3 * 60,
	d1_quota: 6 * 60,
	openai_budget: 6 * 60,
};

/** 알림 3: /api/check 5xx 가 구간 안에 이 건수 이상. 체크 실패는 복구할 수 없어 비율이 아닌 건수로 본다. ⚠️ */
export const CHECK_5XX_MIN = 3;

/** 알림 4: 전체 5xx. 요청이 MIN_REQUESTS 이상이고 비율이 RATIO 초과일 때. ⚠️ */
export const HTTP_5XX = { MIN_REQUESTS: 50, RATIO: 0.01 } as const;

/** 알림 5: AI 실패(타임아웃+오류). 호출이 MIN_CALLS 이상이고 비율이 RATIO 초과일 때. ⚠️ */
export const AI_FAIL = { MIN_CALLS: 20, RATIO: 0.05 } as const;

/** 알림 6: 오늘(판정일) AI 호출이 AI_DAILY_CAP 의 이 비율 이상. ⚠️ */
export const AI_CAP_RATIO = 0.8;

/**
 * 알림 7: Worker 무료 요청 한도(하루, UTC 0시 = 한국 09시 초기화).
 * - 한국 CHECK_HOUR_KST 시 첫 실행에서 사용률이 EARLY_RATIO 이상이면 알린다(하루 끝 80% 예상 신호). ⚠️
 * - 시각과 상관없이 HARD_RATIO 이상이면 알린다.
 */
export const WORKER_QUOTA = {
	DAILY_LIMIT: 100_000,
	CHECK_HOUR_KST: 18,
	EARLY_RATIO: 0.2,
	HARD_RATIO: 0.8,
	/**
	 * 우리 이벤트로 안 잡히는 cron 실행 수(하루). 사전 생성 540 + 감시 144 + 판정 8(04:05~05:50 15분마다, 완료 뒤엔 건너뛰지만 실행은 센다).
	 * cron 실행이 요청 한도에 들어가는지는 문서에 없어 안전하게 더한다.
	 */
	CRON_INVOCATIONS_PER_DAY: 692,
} as const;

/**
 * 알림 8: D1 무료 한도(하루, UTC 0시 = 한국 09시 초기화). 읽기·쓰기 행 중 사용률이 높은 쪽으로 본다.
 * 판단 방식은 알림 7 과 같다(18시까지 EARLY_RATIO, 언제든 HARD_RATIO).
 */
export const D1_QUOTA = {
	ROWS_READ_PER_DAY: 5_000_000,
	ROWS_WRITTEN_PER_DAY: 100_000,
	EARLY_RATIO: 0.2,
	HARD_RATIO: 0.8,
} as const;

/** 알림 9: 이번 달 OpenAI 실제 비용이 예산(REFORECAST.AI_BUDGET_USD)의 이 비율 이상. ⚠️ */
export const OPENAI_BUDGET_RATIO = 0.8;

/** 외부 사용량 조회(알림 8·9)는 매시 첫 감시 실행(분 0~9)에서만 한다. 10분마다 부를 만큼 급하지 않다. */
export const USAGE_CHECK_MINUTE_LT = 10;

/** 알림 10: 프론트 오류가 구간 안에 이 건수 이상. ⚠️ */
export const FRONTEND_ERRORS_MIN = 50;

/** /api/health/cron: 판정 cron(04:05) 뒤 이 시간이 지나도 직전 판정일 기록이 없으면 실패. ⚠️ (판정 소요 시간 실측 전) */
export const JUDGE_GRACE_MINUTES = 30;

/** /api/health 의 DB 확인 제한 시간 */
export const HEALTH_DB_TIMEOUT_MS = 3_000;

/**
 * AI 비용 계산 단가(USD, 100만 토큰당). OpenAI 가격이 바뀌면 고친다.
 * 출력 토큰에는 추론 토큰이 포함된다.
 */
export const AI_PRICE_PER_MTOK = { input: 0.1, cachedInput: 0.01, output: 0.5 } as const;

/** 하루 요약의 재예측(설계 문서 13절) */
export const REFORECAST = {
	/** OpenAI 예산(USD) */
	AI_BUDGET_USD: 50,
	/** 지금까지 + 남은 기간 예상 AI 비용이 예산의 이 비율 이상이면 "예산 증액 또는 CAP 하향" ⚠️ */
	AI_BUDGET_ALERT_RATIO: 0.8,
	/** 이 기간 안에 하루 참여자가 PAID_SWITCH_PARTICIPANTS 를 넘을 것 같으면 "Workers Paid 전환" ⚠️ */
	PAID_SWITCH_PARTICIPANTS: 6_000,
	PAID_SWITCH_LOOKAHEAD_DAYS: 2,
	/** 증가율을 볼 최근 일수 */
	GROWTH_DAYS: 3,
	/** 시나리오 경계(하루 참여자). 이 값 이하이면 그 시나리오. 넘으면 D. ⚠️ */
	SCENARIOS: [
		{ name: "A", maxParticipants: 1_000 },
		{ name: "B", maxParticipants: 5_000 },
		{ name: "C", maxParticipants: 10_000 },
	],
} as const;
