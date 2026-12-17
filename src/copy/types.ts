// 이 폴더(src/copy)는 DB·Env·세션 등 플랫폼 코드를 import 하지 않는다.
// 필요한 외부 기능(fetch, API 키)과 데이터(짤 목록)는 CopyDeps 로 주입받는다.
//
// 1인 하루 AI 호출 2회:
//   새벽(dawn)     — 판정 뒤 cron 이 1번 호출해 "오늘 쓸 예비 칭찬"과 "어제 실패면 돌려까기"를 함께 받는다.
//   실시간(realtime) — 체크할 때 1번. 그날 한 줄 기록과 완료 시각까지 반영한 칭찬.
// 새벽 생성만 실패 시 1번 재시도하므로 최대 3회.

/** praise: 체크했을 때 칭찬 / roast: 안 했을 때 돌려까기 */
export type CopyKind = "praise" | "roast";

/** 지금까지의 달성 현황 */
export interface Progress {
	/** 참여 몇 번째 날인지(등록한 날이 1) */
	dayIndex: number;
	/** 참여 일수(등록한 날 ~ 12/31) */
	joinedDays: number;
	/** 확정된 성공 일수 */
	successDays: number;
	/** 지금 이어지는 연속 성공 일수. 칭찬 강도에 쓴다. */
	streak: number;
}

/** 나한테 건 베팅 현황. 목표가 바뀌었으면 새 목표에 건 베팅만 센다. */
export interface BetStatus {
	success: number;
	fail: number;
	/** 건 친구의 표시 이름. 문구 재료로만 쓰고 로그에 남기지 않는다. */
	bettorNames: readonly string[];
}

/** 새벽·실시간 공통 문구 재료 */
export interface CopyContext {
	/** 사용자의 목표 문장 */
	goal: string;
	progress: Progress;
	/** 베팅이 꺼져 있거나 건 사람이 없으면 생략 */
	bets?: BetStatus;
}

/** 새벽 일괄 생성 입력(사람 1명) */
export interface DawnCopyInput extends CopyContext {
	/** 어제 판정이 실패였으면 true — 돌려까기도 함께 만든다 */
	yesterdayFailed: boolean;
}

/** 체크할 때 실시간 생성 입력. 결과는 칭찬이다. */
export interface RealtimeCopyInput extends CopyContext {
	/** 체크할 때 남긴 한 줄 기록(선택, 40자) */
	note?: string;
	/** 완료 시각(epoch ms, 서버가 저장한 값) */
	checkedAt: number;
	/** 오늘 새벽에 만들어 둔 예비 칭찬. AI 가 안 되면 이걸 쓴다. 없으면 공용 문구. */
	spare?: CopyText;
}

/** 짤과 자막. 짤 이미지는 라이브러리에서 고르고 AI 는 자막만 쓴다. */
export interface MemeCaption {
	memeId: string;
	top?: string;
	bottom?: string;
}

/** 문구 한 장의 내용 */
export interface CopyText {
	/** 60자 이하 */
	text: string;
	/** 짤이 붙는 날만 */
	meme?: MemeCaption;
}

/** ai: 방금 AI 가 만든 문구 / spare: 새벽 예비 문구 / common: 미리 써 둔 공용 문구 */
export type CopySource = "ai" | "spare" | "common";

/**
 * AI 문구를 못 쓴 이유(로그용 — 사용자 입력은 넣지 않는다).
 * ai_off: 서비스 상한 초과·기능 스위치 꺼짐·몰림 / input_blocked: 입력 검사 탈락 /
 * timeout: 시간 초과 / ai_error: 호출 오류 / bad_output: 형식·출력 검사 탈락, 검사 결과 없음
 */
export type FallbackReason = "ai_off" | "input_blocked" | "timeout" | "ai_error" | "bad_output";

export interface CopyResult extends CopyText {
	kind: CopyKind;
	source: CopySource;
	/** source 가 ai 가 아닐 때만 */
	reason?: FallbackReason;
}

/** 새벽 일괄 생성 결과 */
export interface DawnCopyResult {
	/** 오늘 쓸 예비 칭찬 */
	praiseSpare: CopyResult;
	/** 어제 실패였을 때만. 다음 접속 때 보여줄 돌려까기. */
	roast?: CopyResult;
	/** 실제로 부른 AI 호출 수(재시도 포함). 호출하는 쪽이 하루 상한 집계에 쓴다. */
	aiCalls: number;
}

/** 실시간 생성 결과 */
export interface RealtimeCopyResult {
	copy: CopyResult;
	/** 실제로 부른 AI 호출 수(0 또는 1) */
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
	/** 서비스 하루 상한 초과·AI 생성 스위치 꺼짐·몰림이면 false — AI 를 부르지 않는다 */
	aiAllowed: boolean;
	/** 고를 수 있는 짤. 짤 스위치가 꺼졌거나 비어 있으면 짤 없이 문구만. */
	memes?: readonly MemeOption[];
}
