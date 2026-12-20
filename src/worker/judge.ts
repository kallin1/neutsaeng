// 판정 확정(cron 전용). API 로 판정을 쓰는 경로는 만들지 않는다.
// SQL 한 문장으로 참여자 전원을 처리해 D1 쿼리 수가 사용자 수와 무관하다.
// INSERT OR IGNORE 라서 같은 판정일로 다시 돌아도 이미 확정된 값은 바뀌지 않는다.

import { SEASON_LAST_DAY } from "../shared/day.ts";

export interface JudgeSummary {
	judgeDate: string;
	/** 이번 실행에서 새로 기록한 판정 수(다시 돌면 0) */
	judged: number;
}

/**
 * 그 판정일에 참여 중인 사람(목표 시작일 ≤ 판정일 ≤ 목표 종료일, 12/31 이하)마다
 * 그날 체크가 있으면 성공(1), 없으면 실패(0)를 기록한다.
 * checks.judge_date 는 서버가 저장 시각으로 정한 값이라 마감(04:00) 뒤 체크는 다음 날 몫이다.
 */
export async function judgeDay(db: D1Database, judgeDate: string): Promise<JudgeSummary> {
	if (judgeDate > SEASON_LAST_DAY) return { judgeDate, judged: 0 };
	const r = await judgeDayStmt(db, judgeDate).run();
	return { judgeDate, judged: r.meta.changes };
}

function judgeDayStmt(db: D1Database, judgeDate: string): D1PreparedStatement {
	return db
		.prepare(
			`INSERT OR IGNORE INTO judgments (user_id, judge_date, success)
			 SELECT g.user_id, ?1,
			        EXISTS (SELECT 1 FROM checks c WHERE c.user_id = g.user_id AND c.judge_date = ?1)
			 FROM goals g
			 WHERE g.start_date <= ?1 AND g.end_date >= ?1`,
		)
		.bind(judgeDate);
}
