import type { CopyKind } from "./types.ts";

/**
 * 새벽 예비 문구도 없을 때 쓰는 공용 문구 풀(AI 한도 초과, 오류, 검사 탈락).
 * TODO: 문구를 더 채운다.
 */
export const FALLBACK_COPIES: Record<CopyKind, readonly string[]> = {
	praise: ["오늘도 해냈네요. 이 정도면 늦게 시작한 게 아니라 타이밍을 고른 거예요."],
	roast: ["어제는 쉬셨군요. 목표도 같이 쉬었대요. 오늘은 둘 다 출근해 볼까요?"],
};

/** 대체 문구 하나를 고른다. seed 가 같으면 같은 문구. */
export function pickFallback(kind: CopyKind, seed = 0): string {
	const pool = FALLBACK_COPIES[kind];
	return pool[Math.abs(Math.trunc(seed)) % pool.length]!;
}
