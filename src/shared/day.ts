/**
 * 판정일 계산.
 *
 * - 판정일(judge date)은 한국 날짜 "YYYY-MM-DD" 문자열이다.
 * - 하루의 경계는 한국 시간(KST, UTC+9) 새벽 4시. KST 00:00~03:59 는 전날 몫이다.
 * - 기기 시간대에 영향받지 않도록 모든 계산을 UTC 로 한다(getUTC* / Date.UTC 만 사용).
 *
 * KST 04:00 = UTC 19:00(전날) 이므로, 판정일 = (UTC 시각 + 5시간)의 UTC 날짜.
 */

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** KST 오프셋(+9h) - 경계(4h) */
const JUDGE_SHIFT_MS = (9 - 4) * HOUR_MS;

/** 판정일 마감 시각의 UTC 시(다음 날 KST 04:00 = 당일 UTC 19:00) */
const DEADLINE_UTC_HOUR = 19;

/**
 * 시즌 첫 판정일. 기록판은 이날부터 칸을 그린다.
 * 베타(12/23~25) 동안은 베타 시작일. 정식 출시(12/26) 때 "2026-12-26" 으로 바꾼다.
 */
export const RELEASE_DATE = "2026-12-23";

/**
 * 정식 출시 판정일. 이날 판정이 시작되는 시각(한국 12/26 04:00)부터 누구나 가입할 수 있다.
 * 그 전에는 베타 초대 링크를 거쳤거나 공유 링크로 들어온 사람만 가입한다(src/worker/beta.ts).
 * 00:00 이 아니라 04:00 인 이유: 12/26 00:00~03:59 에 등록하면 시작일이 12/25(베타 기간)가 되기 때문.
 */
export const SERVICE_OPEN_DAY = "2026-12-26";

/** 그 시각에 정식 서비스가 열려 있는지(판정일 기준). */
export function isServiceOpen(at: Date): boolean {
	return judgeDateOf(at) >= SERVICE_OPEN_DAY;
}

/** 시즌 마지막 판정일 */
export const SEASON_LAST_DAY = "2026-12-31";

const JUDGE_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function formatUtcDate(ms: number): string {
	return new Date(ms).toISOString().slice(0, 10);
}

/** "YYYY-MM-DD" → 그 날짜 UTC 자정의 epoch ms. 형식·실존 날짜가 아니면 throw. */
function parseJudgeDate(judgeDate: string): number {
	const m = JUDGE_DATE_RE.exec(judgeDate);
	if (!m) throw new RangeError(`판정일 형식이 아닙니다: ${judgeDate}`);
	const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
	if (formatUtcDate(ms) !== judgeDate) throw new RangeError(`없는 날짜입니다: ${judgeDate}`);
	return ms;
}

/** 그 시각이 속한 판정일(한국 날짜, YYYY-MM-DD). */
export function judgeDateOf(at: Date): string {
	const ms = at.getTime();
	if (Number.isNaN(ms)) throw new RangeError("유효하지 않은 시각입니다");
	return formatUtcDate(ms + JUDGE_SHIFT_MS);
}

/** 그 판정일의 마감 시각(다음 날 KST 04:00). 이 시각부터는 다음 판정일이다. */
export function deadlineOf(judgeDate: string): Date {
	return new Date(parseJudgeDate(judgeDate) + DEADLINE_UTC_HOUR * HOUR_MS);
}

/** 판정일에 n일을 더한 판정일(n 은 음수 가능). */
export function addDays(judgeDate: string, n: number): string {
	return formatUtcDate(parseJudgeDate(judgeDate) + n * DAY_MS);
}

/** from 에서 to 까지 며칠 차이인지(to 가 앞이면 음수). 둘 다 판정일. */
export function daysBetween(from: string, to: string): number {
	return Math.round((parseJudgeDate(to) - parseJudgeDate(from)) / DAY_MS);
}

/** 판정일의 요일. 0=일 … 6=토 (한국 날짜 기준) */
export function weekdayOf(judgeDate: string): number {
	return new Date(parseJudgeDate(judgeDate)).getUTCDay();
}

/** 오늘(그 시각의 판정일) 포함 시즌 남은 날 수. 시즌이 끝났으면 0. */
export function daysLeft(at: Date): number {
	const today = parseJudgeDate(judgeDateOf(at));
	const last = parseJudgeDate(SEASON_LAST_DAY);
	if (today > last) return 0;
	return Math.round((last - today) / DAY_MS) + 1;
}

/** 기록판 첫 칸. 시즌 첫날 전에 시작한 사람은 자기 시작일부터, 아니면 시즌 첫날부터 그린다. */
export function boardStartOf(startDate: string): string {
	return daysBetween(startDate, RELEASE_DATE) > 0 ? startDate : RELEASE_DATE;
}
