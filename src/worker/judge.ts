// 판정 확정(cron 전용). API 로 판정을 쓰는 경로는 만들지 않는다.
// SQL 한 문장으로 참여자 전원을 처리해 D1 쿼리 수가 사용자 수와 무관하다.
// INSERT OR IGNORE 라서 같은 판정일로 다시 돌아도 이미 확정된 값은 바뀌지 않는다.

import { SEASON_LAST_DAY } from "../shared/day.ts";
import { CURRENT_GOAL_ROUND } from "./goal-round.ts";

export interface JudgeSummary {
	judgeDate: string;
	/** 이번 실행에서 새로 기록한 판정 수(다시 돌면 0) */
	judged: number;
	/** 시즌 결과를 쓴 사람 수(12/31 확정 때만, 아니면 0) */
	results: number;
}

/**
 * 그 판정일에 참여 중인 사람(목표 시작일 ≤ 판정일 ≤ 목표 종료일, 12/31 이하)마다
 * 그날 체크가 있으면 성공(1), 없으면 실패(0)를 기록한다.
 * checks.judge_date 는 서버가 저장 시각으로 정한 값이라 마감(04:00) 뒤 체크는 다음 날 몫이다.
 */
export async function judgeDay(db: D1Database, judgeDate: string, at: number): Promise<JudgeSummary> {
	if (judgeDate > SEASON_LAST_DAY) return { judgeDate, judged: 0, results: 0 };
	if (judgeDate < SEASON_LAST_DAY) {
		const r = await judgeDayStmt(db, judgeDate).run();
		return { judgeDate, judged: r.meta.changes, results: 0 };
	}
	// 마지막 날 판정과 시즌 결과를 한 batch(트랜잭션)로: 판정만 쓰이고 결과가 빠지는 일이 없다.
	const [judged, results] = await db.batch([judgeDayStmt(db, judgeDate), seasonResultsStmt(db, at)]);
	return { judgeDate, judged: judged?.meta.changes ?? 0, results: results?.meta.changes ?? 0 };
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

/**
 * 사람별 "참여 며칠 중 며칠 성공". 참여 일수는 판정 행 수가 아니라 목표 기간(시작일~12/31)으로 센다.
 * 판정이 빠진 날이 있어도 분모가 줄어 성공률이 부풀지 않게 하려는 것.
 * 다시 돌면 같은 값으로 덮어쓴다(빠진 판정을 채운 뒤 다시 돌려 고칠 수 있다).
 */
function seasonResultsStmt(db: D1Database, at: number): D1PreparedStatement {
	return db
		.prepare(
			`INSERT INTO results (user_id, success_days, joined_days, bets_success, bets_fail, computed_at)
			 SELECT g.user_id,
			        (SELECT COUNT(*) FROM judgments j
			          WHERE j.user_id = g.user_id AND j.success = 1
			            AND j.judge_date BETWEEN g.start_date AND ?1),
			        CAST(julianday(MIN(g.end_date, ?1)) - julianday(g.start_date) AS INTEGER) + 1,
			        (SELECT COUNT(*) FROM bets b
			          WHERE b.owner_id = g.user_id AND b.goal_round = ${CURRENT_GOAL_ROUND} AND b.pick = 'success'),
			        (SELECT COUNT(*) FROM bets b
			          WHERE b.owner_id = g.user_id AND b.goal_round = ${CURRENT_GOAL_ROUND} AND b.pick = 'fail'),
			        ?2
			 FROM goals g
			 WHERE g.start_date <= ?1
			 ON CONFLICT(user_id) DO UPDATE SET
			   success_days = excluded.success_days,
			   joined_days  = excluded.joined_days,
			   bets_success = excluded.bets_success,
			   bets_fail = excluded.bets_fail,
			   computed_at  = excluded.computed_at`,
		)
		.bind(SEASON_LAST_DAY, at);
}
