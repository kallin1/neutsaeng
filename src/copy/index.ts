import { pickFallback } from "./fallback.ts";
import type {
	CopyDeps,
	CopyKind,
	CopyResult,
	DawnCopyInput,
	DawnCopyResult,
	FallbackReason,
	RealtimeCopyInput,
} from "./types.ts";

export type * from "./types.ts";

/**
 * 새벽 일괄 생성(cron, 사람 1명). AI 1번 호출로 예비 칭찬과 (어제 실패면) 돌려까기를 함께 받는다.
 * 지금은 공용 문구만 반환한다.
 *
 * TODO:
 *  1. deps.aiAllowed 가 false 면 AI 를 부르지 않고 공용 문구
 *  2. 입력 검사 — 욕설·혐오 표현이 있으면 AI 를 부르지 않는다
 *  3. 프롬프트 — 고정 지시문은 앞, 사용자 값(목표·친구 이름)은 데이터로만 뒤에(캐시 할인)
 *  4. AI 호출 → 출력 검사(금지 주제, 60자 이하, 짤 id 가 deps.memes 에 있는지)
 *  5. 실패 시 1번만 재시도, 그래도 안 되면 공용 문구 + reason
 */
export async function generateDawnCopies(input: DawnCopyInput, _deps?: CopyDeps): Promise<DawnCopyResult> {
	const seed = input.progress.dayIndex;
	return {
		praiseSpare: common("praise", seed, "not_implemented"),
		...(input.yesterdayFailed ? { roast: common("roast", seed, "not_implemented") } : {}),
	};
}

/**
 * 체크할 때 실시간 칭찬. 지금은 예비 문구(있으면) 또는 공용 문구만 반환한다.
 *
 * TODO:
 *  1. deps.aiAllowed 가 false 면 AI 를 부르지 않는다
 *  2. 입력 검사 — 목표·한 줄 기록에 욕설·혐오 표현이 있으면 AI 를 부르지 않는다
 *  3. 프롬프트 — 새벽 재료에 한 줄 기록과 완료 시각을 더한다
 *  4. AI 호출(5초 제한, 재시도 없음) → 출력 검사
 *  5. 실패하면 input.spare, 없으면 공용 문구 + reason
 */
export async function generateRealtimeCopy(input: RealtimeCopyInput, _deps?: CopyDeps): Promise<CopyResult> {
	return fallbackFor(input, "not_implemented");
}

/** 실시간 실패 시: 예비 문구가 있으면 그것, 없으면 공용 문구 */
function fallbackFor(input: RealtimeCopyInput, reason: FallbackReason): CopyResult {
	if (input.spare) return { ...input.spare, kind: "praise", source: "spare", reason };
	return common("praise", input.progress.dayIndex, reason);
}

function common(kind: CopyKind, seed: number, reason: FallbackReason): CopyResult {
	return { kind, text: pickFallback(kind, seed), source: "common", reason };
}
