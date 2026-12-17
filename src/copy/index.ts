import { pickFallback } from "./fallback.ts";
import type { CopyDeps, CopyInput, CopyOutput } from "./types.ts";

export type { CopyDeps, CopyInput, CopyKind, CopyOutput } from "./types.ts";

/**
 * 칭찬/돌려까기 문구를 만든다. 지금은 대체 문구만 반환한다.
 *
 * TODO:
 *  1. deps.aiAllowed 가 false(AI_DAILY_CAP 초과)면 AI 를 부르지 않고 대체 문구
 *  2. 입력 검사 — 목표·한 줄 기록은 지시문과 분리해 데이터로만 넣는다
 *  3. AI 호출(시간 초과 8초) → 출력 검사(금지 주제: 외모, 성격, 가정사, 건강, 성별, 지역, 종교, 정치)
 *  4. 실패·시간 초과·검사 탈락이면 1번만 재시도(1인 하루 최대 2회), 그래도 안 되면 대체 문구 + reason
 */
export async function generateCopy(input: CopyInput, _deps?: CopyDeps): Promise<CopyOutput> {
	return {
		text: pickFallback(input.kind, input.dayIndex),
		fallback: true,
		reason: "not_implemented",
	};
}
