/** 한 줄 기록 최대 길이(글자 수) */
export const NOTE_MAX_LENGTH = 40;

/** 체크 API 응답의 체크 */
export interface CheckView {
	/** 판정일(YYYY-MM-DD). 서버 시각으로 정한다. */
	judgeDate: string;
	/** 서버에 저장된 시각(epoch ms) */
	checkedAt: number;
	note: string | null;
}
