// 이 폴더(src/copy)는 DB·Env·세션 등 플랫폼 코드를 import 하지 않는다.
// 필요한 외부 기능(fetch, API 키)은 CopyDeps 로 주입받는다.

/** praise: 체크했을 때 칭찬 / roast: 안 했을 때 돌려까기 */
export type CopyKind = "praise" | "roast";

export interface CopyInput {
	kind: CopyKind;
	/** 사용자의 목표 문장 */
	goal: string;
	/** 시즌 몇 번째 날인지(1부터) */
	dayIndex: number;
	/** 현재 연속 성공 일수 */
	streak: number;
	/** 체크할 때 남긴 한 줄 기록(선택) */
	note?: string;
}

export interface CopyOutput {
	text: string;
	/** 문구와 함께 보여줄 이미지 ID(선택) */
	imageId?: string;
	/** 대체 문구를 썼으면 true */
	fallback: boolean;
	/** 대체 문구를 쓴 이유(로그용 — 사용자 입력은 넣지 않는다) */
	reason?: string;
}

/** 호출하는 쪽(Worker)이 넘겨주는 외부 의존성. 테스트에서는 가짜 fetch 를 넣는다. */
export interface CopyDeps {
	fetch: typeof fetch;
	apiKey: string;
	/** 서비스 하루 상한을 넘었으면 false — AI 를 부르지 않고 대체 문구 */
	aiAllowed: boolean;
}
