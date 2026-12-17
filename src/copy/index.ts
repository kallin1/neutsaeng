import { pickFallback } from "./fallback.ts";
import type { CopyDeps, CopyInput, CopyOutput } from "./types.ts";

export type { CopyDeps, CopyInput, CopyKind, CopyOutput } from "./types.ts";

/**
 * 칭찬/돌려까기 문구를 만든다. 지금은 대체 문구만 반환한다.
 *
 * 1인 하루 AI 호출: 사전 생성 1회(그날의 성공·실패 문구 2개) + 재생성 또는 조회 시점 생성 1회.
 *
 * TODO:
 *  1. deps.aiAllowed 가 false(AI_DAILY_CAP 초과)면 AI 를 부르지 않고 대체 문구
 *  2. 입력 검사 — 욕설·혐오 표현이 있으면 AI 를 부르지 않는다.
 *     목표·한 줄 기록·친구 표시 이름은 지시문과 분리해 데이터로만 넣는다(고정 지시문은 앞, 값은 뒤: 캐시 할인)
 *  3. 문구 재료: 목표, 그날 한 줄 기록, 지금까지의 달성 현황, 베팅 현황과 건 친구, 완료 시각
 *  4. AI 호출(검사 모델 지정: 입력·출력 검사 결과가 응답에 함께 옴) → 출력 검사(금지 주제: 외모, 성격, 가정사, 건강, 성별, 지역, 종교, 정치 / 60자 이하). 검사 결과가 없으면 탈락
 *  5. 재생성·조회 시점 생성: 재시도 없음. 5초 초과·오류·검사 탈락·몰림이면 사전 생성 문구, 없으면 공용 문구 + reason
 *     사전 생성: 호출 1회로 그날의 성공·실패 문구 2개. 실패한 사용자는 호출 측이 다음 실행에서 다시 처리
 */
export async function generateCopy(input: CopyInput, _deps?: CopyDeps): Promise<CopyOutput> {
	return {
		text: pickFallback(input.kind, input.dayIndex),
		fallback: true,
		reason: "not_implemented",
	};
}
