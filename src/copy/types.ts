// 이 폴더(src/copy)는 DB·Env·세션 등 플랫폼 코드를 import 하지 않는다.
// 필요한 외부 기능(fetch, API 키)과 데이터(짤 목록)는 CopyDeps 로 주입받는다.
//
// 1인 하루 AI 호출: 사전 생성 1회 + 재생성 또는 조회 시점 생성 1회.
//   사전 생성(pregen) — 한국 09:00~18:00 cron 이 1번 호출해 그날의 칭찬·돌려까기를 함께 받는다(한 줄 기록 없음).
//                       모듈은 재시도하지 않는다. 실패하면 호출하는 쪽이 다음 실행에서 다시 고른다(재시도 상한).
//   실시간(realtime)   — 재생성: 한 줄 기록을 쓴 성공자만 체크 직후 1번.
//                       조회 시점 생성: 사전 생성 문구가 없을 때 문구를 볼 때 1번(칭찬 또는 돌려까기).

/** praise: 체크했을 때 칭찬 / roast: 안 했을 때 돌려까기 */
export type CopyKind = "praise" | "roast";

/**
 * 말투. hype: 과한 주접 / bro: 번역투 "헤이 브로" / meme: 인터넷 밈 /
 * naruto: "미안하다 이거 보여주려고 어그로 끌었다" 장문 패러디(칭찬만) / chat: 문자 화면 짤
 */
export type CopyTone = "hype" | "bro" | "meme" | "naruto" | "chat";

/**
 * 지금까지의 달성 현황.
 * successDays·streak 은 문구를 쓸 그날의 전날까지 확정된 값이다(그날은 아직 판정 전이라 넣지 않는다).
 */
export interface Progress {
	/** 참여 몇 번째 날인지(등록한 날이 1) */
	dayIndex: number;
	/** 참여 일수(등록한 날 ~ 12/31) */
	joinedDays: number;
	/** 전날까지 확정된 성공 일수 */
	successDays: number;
	/** 전날까지 이어진 연속 성공 일수. 칭찬 강도에 쓴다. */
	streak: number;
}

/** 나한테 건 베팅 현황. 목표가 바뀌었으면 새 목표에 건 베팅만, 바꾼 베팅은 지금 값으로 센다. */
export interface BetStatus {
	success: number;
	fail: number;
	/** 건 친구의 표시 이름. 문구 재료로만 쓰고 로그에 남기지 않는다. */
	bettorNames: readonly string[];
}

/** 사전 생성·실시간 공통 문구 재료(dayIndex 는 문구를 쓸 그날 기준) */
export interface CopyContext {
	/** 사용자의 목표 문장 */
	goal: string;
	progress: Progress;
	/** 건 사람이 없거나, 사전 생성인데 아직 베팅을 받는 중이면 생략 */
	bets?: BetStatus;
	/** 이 사람이 최근에 본 문구(최근 것부터, 최대 RECENT_COPY_LIMIT). 같은 짤과 농담이 되풀이되지 않게 한다. */
	recent?: readonly CopyText[];
}

/** 사전 생성 입력(사람 1명, 그날 하루분) */
export type PregenCopyInput = CopyContext;

/**
 * 실시간 생성 입력.
 * 재생성: kind praise + note + checkedAt + spare(사전 생성 칭찬)
 * 조회 시점 생성: kind praise(체크함) 또는 roast(실패 확정), spare 없음
 */
export interface RealtimeCopyInput extends CopyContext {
	kind: CopyKind;
	/** 체크할 때 남긴 한 줄 기록(칭찬만, 선택, 40자) */
	note?: string;
	/** 완료 시각(칭찬만, epoch ms, 서버가 저장한 값) */
	checkedAt?: number;
	/** 같은 종류의 사전 생성 문구. AI 가 안 되면 이걸 쓴다. 없으면 공용 문구. */
	spare?: CopyText;
	/** 공용 문구를 고를 seed(fallbackSeed(userId, judgeDate)). 없으면 dayIndex. */
	fallbackSeed?: number;
	/** 한 줄 기록이 있는 칭찬의 스타일을 정해 둔다(로컬 개발 도구용). 없으면 서버가 비율대로 고른다. */
	style?: PraiseStyle;
	/** 말투를 정해 둔다. 없으면 서버가 비율대로 고른다(style 이 있으면 그에 맞는 말투 중에서). */
	tone?: CopyTone;
}

/**
 * 한 줄 기록이 있는 칭찬의 스타일. 말투에서 정해진다. note: 기록이 중심 재료(주접·브로) / meme: 밈이 중심(밈·나루토·문자 짤).
 * 기록이 없거나 칭찬이 아니면 스타일이 없다.
 */
export type PraiseStyle = "note" | "meme";

/** 짤과 자막. 짤 이미지는 라이브러리에서 고르고 AI 는 자막만 쓴다. */
export interface MemeCaption {
	memeId: string;
	top?: string;
	bottom?: string;
}

/** 문구 한 장의 내용 */
export interface CopyText {
	/** 말투별 상한(limits.ts) 이하 */
	text: string;
	/** 짤이 붙는 날만 */
	meme?: MemeCaption;
}

/** ai: 방금 AI 가 만든 문구 / spare: 사전 생성 문구 / common: 미리 써 둔 공용 문구 */
export type CopySource = "ai" | "spare" | "common";

/**
 * AI 문구를 못 쓴 이유(로그용 — 사용자 입력은 넣지 않는다).
 * ai_off: 서비스 상한 초과·OpenAI 키 없음·몰림 / input_blocked: 입력 검사 탈락 /
 * timeout: 시간 초과 / ai_error: 호출 오류 / bad_output: 형식·출력 검사 탈락, 검사 결과 없음
 */
export type FallbackReason = "ai_off" | "input_blocked" | "timeout" | "ai_error" | "bad_output";

export interface CopyResult extends CopyText {
	kind: CopyKind;
	source: CopySource;
	/** source 가 ai 가 아닐 때만 */
	reason?: FallbackReason;
	/** AI 가 한 줄 기록이 있는 칭찬을 만들었을 때 쓴 스타일(재현·확인용으로 저장한다) */
	style?: PraiseStyle;
}

/**
 * 사전 생성 결과. 실패하면 공용 문구로 채우지 않고 실패를 돌려준다 —
 * 호출하는 쪽이 다음 실행에서 다시 고르거나(재시도 상한), 끝내 없으면 조회 시점 생성으로 넘긴다.
 * input_blocked 는 다시 불러도 같으므로 재시도하지 않는다.
 */
export type PregenCopyResult =
	| { ok: true; praise: CopyText; roast: CopyText; aiCalls: number }
	| { ok: false; reason: FallbackReason; aiCalls: number };

/** 실시간 생성 결과 */
export interface RealtimeCopyResult {
	copy: CopyResult;
	/** 실제로 부른 AI 호출 수(0 또는 1). 호출하는 쪽이 하루 상한 집계에 쓴다. */
	aiCalls: number;
}

/** 짤 라이브러리의 한 항목(사용 중지된 짤은 넘기지 않는다) */
export interface MemeOption {
	id: string;
	/** 예: 칭찬, 돌려까기, 상황 태그 */
	tags: readonly string[];
}

/** 호출하는 쪽(Worker)이 넘겨주는 외부 의존성. 테스트에서는 가짜 fetch 를 넣는다. */
export interface CopyDeps {
	fetch: typeof fetch;
	apiKey: string;
	/**
	 * OpenAI 에 보내는 사용자 구분값(safety_identifier). 악용 시 조직 전체가 아니라 그 사용자만 막히게 한다.
	 * 사용자 ID 를 그대로 넣지 않고 부르는 쪽이 HMAC 으로 가린 값을 준다. 없으면 보내지 않는다.
	 */
	safetyIdentifier?: string;
	/** 서비스 하루 상한 초과·OpenAI 키 없음·몰림이면 false — AI 를 부르지 않는다 */
	aiAllowed: boolean;
	/** 고를 수 있는 짤. 비어 있으면 짤 없이 문구만. */
	memes?: readonly MemeOption[];
	/**
	 * AI 를 실제로 부를 때마다 결과를 알려 준다(감시·비용 측정용). 문구 내용은 넘기지 않는다.
	 * 여기서 던진 오류는 무시된다 — 측정이 문구 생성을 막으면 안 된다.
	 */
	onCall?: (call: AiCallObservation) => void;
}

/** AI 호출 1번의 결과. "ok" 는 검사를 통과한 출력을 받았다는 뜻(형식 검사 전). 실제로 부른 뒤라 ai_off 는 오지 않는다. */
export type AiCallOutcome = "ok" | FallbackReason;

export interface AiCallObservation {
	outcome: AiCallOutcome;
	/** 요청부터 응답 본문을 다 받을 때까지 */
	ms: number;
	/** 응답에 사용량이 있을 때만. 실패 응답이어도 본문을 받았으면 비용이 생긴다. */
	usage?: AiTokenUsage;
}

export interface AiTokenUsage {
	inputTokens: number;
	/** inputTokens 중 캐시로 할인된 것 */
	cachedTokens: number;
	/** 추론 토큰 포함 */
	outputTokens: number;
}
