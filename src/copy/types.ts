// 문구 생성 모듈의 입출력 타입.
// 이 폴더(src/copy)는 DB·Env·세션 등 플랫폼 코드를 import 하지 않는다.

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
	/** 체크할 때 남긴 한 줄 메모(선택) */
	note?: string;
}

export interface CopyOutput {
	text: string;
	/** 문구와 함께 보여줄 이미지 ID(선택) */
	imageId?: string;
	/** 대체 문구를 썼으면 true */
	fallback: boolean;
	/** 대체 문구를 쓴 이유 등(로그·디버그용) */
	reason?: string;
}
