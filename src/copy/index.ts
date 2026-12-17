import { pickFallback } from "./fallback.ts";
import type { CopyInput, CopyOutput } from "./types.ts";

export type { CopyInput, CopyKind, CopyOutput } from "./types.ts";

/**
 * 칭찬/돌려까기 문구를 만든다.
 *
 * 지금은 대체 문구만 반환한다.
 * TODO:
 *  1. 입력 검사 (goal·note 길이, 금칙어 등)
 *  2. AI 호출 (API 키·호출 함수는 인자로 주입받는다 — 이 모듈은 Env 를 직접 읽지 않는다)
 *  3. 출력 검사 (길이, 금칙어, 형식)
 *  4. 실패하면 1회 재시도, 그래도 실패하면 대체 문구 + reason
 */
export async function generateCopy(input: CopyInput): Promise<CopyOutput> {
	return {
		text: pickFallback(input.kind, input.dayIndex),
		fallback: true,
		reason: "not_implemented",
	};
}
