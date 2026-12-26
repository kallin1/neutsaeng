// AI 문구용 D1 읽기·쓰기. SQL 은 모두 prepare().bind() 로만.
// 테이블: migrations/0001_init.sql(goals, checks, judgments, copies, ai_usage), 0002_ai_copy.sql(나머지),
//         0003_pregen_claim.sql(pregen_copies.claimed_at), 0007_copy_style.sql(copies.style), 0011_bets.sql(bets),
//         0014_copy_claims.sql(copy_claims), 0017_day_fails.sql(day_fails)

import {
	type BetStatus,
	type CopyKind,
	type CopyResult,
	type CopyText,
	type JudgmentRow,
	type PregenCandidate,
	type PregenMetrics,
	type PregenState,
	type PregenStatus,
	MAX_BETTOR_NAMES,
	PREGEN_ACTIVE_DAYS,
	PREGEN_MAX_ATTEMPTS,
	RECENT_COPY_LIMIT,
} from "../../copy/index.ts";
import { addDays } from "../../shared/day.ts";
import { DEFAULT_DISPLAY_NAME } from "../accounts.ts";
import { CURRENT_GOAL_ROUND } from "../goal-round.ts";

// ── 하루 AI 호출 수 ─────────────────────────────────────

export async function getAiUsed(db: D1Database, judgeDate: string): Promise<number> {
	const row = await db.prepare("SELECT calls FROM ai_usage WHERE judge_date = ?").bind(judgeDate).first<{ calls: number }>();
	return row?.calls ?? 0;
}

/**
 * AI 를 부르기 전에 하루 호출 수를 calls 만큼 미리 올린다. 올려도 상한(cap) 이하일 때만 올리고 true.
 * 읽고 나중에 더하면 동시에 들어온 요청들이 같이 상한 아래로 보고 넘길 수 있어, 확인과 증가를 한 문장으로 한다.
 * 실제로 부른 수가 적으면 addAiCallsStmt 에 음수를 넣어 돌려놓는다.
 */
export async function reserveAiCalls(db: D1Database, judgeDate: string, calls: number, cap: number): Promise<boolean> {
	if (calls <= 0) return true;
	const row = await db
		.prepare(
			`INSERT INTO ai_usage (judge_date, calls) SELECT ?1, ?2 WHERE ?2 <= ?3
			 ON CONFLICT(judge_date) DO UPDATE SET calls = ai_usage.calls + excluded.calls
			 WHERE ai_usage.calls + excluded.calls <= ?3
			 RETURNING calls`,
		)
		.bind(judgeDate, calls, cap)
		.first<{ calls: number }>();
	return row !== null;
}

/** 하루 호출 수에 calls 를 더한다(음수면 미리 올린 몫을 돌려놓는다). */
export function addAiCallsStmt(db: D1Database, judgeDate: string, calls: number): D1PreparedStatement {
	return db
		.prepare(
			"INSERT INTO ai_usage (judge_date, calls) VALUES (?, ?) ON CONFLICT(judge_date) DO UPDATE SET calls = calls + excluded.calls",
		)
		.bind(judgeDate, calls);
}

// ── 판정 ────────────────────────────────────────────────

interface JudgmentDbRow {
	user_id: string;
	judge_date: string;
	success: number;
}

function toJudgment(r: JudgmentDbRow): JudgmentRow {
	return { judgeDate: r.judge_date, success: r.success === 1 };
}

/** 여러 사용자의 참여 시작일부터 그날 전까지의 판정(사전 생성 대상 한꺼번에) */
export async function getJudgmentsBefore(
	db: D1Database,
	userIds: readonly string[],
	judgeDate: string,
): Promise<Map<string, JudgmentRow[]>> {
	const map = new Map<string, JudgmentRow[]>(userIds.map((id) => [id, []]));
	if (userIds.length === 0) return map;
	// 자리표시자 개수만 만들고 값은 bind 로 넘긴다.
	const marks = userIds.map(() => "?").join(", ");
	const { results } = await db
		.prepare(
			`SELECT j.user_id, j.judge_date, j.success FROM judgments j JOIN goals g ON g.user_id = j.user_id
			 WHERE j.judge_date >= g.start_date AND j.judge_date < ? AND j.user_id IN (${marks})`,
		)
		.bind(judgeDate, ...userIds)
		.all<JudgmentDbRow>();
	for (const r of results) map.get(r.user_id)?.push(toJudgment(r));
	return map;
}

// ── 베팅 현황 ───────────────────────────────────────────

/**
 * 사람별 지금 목표에 건 베팅 수와 최근에 걸거나 바꾼 사람 이름을 읽는 두 문장. 결과는 betStatusesOf 로 묶는다.
 * closedBefore 를 주면 베팅 마감일이 그 판정일보다 앞선 사람만 읽는다.
 * 기본 이름은 "참여자 님"으로 부르게 되어 이름 후보에서 뺀다.
 */
export function betStatusStmts(db: D1Database, userIds: readonly string[], closedBefore?: string): D1PreparedStatement[] {
	const ids = JSON.stringify(userIds);
	const closed = closedBefore === undefined ? "" : " AND g.bet_deadline_date < ?";
	const closedArgs = closedBefore === undefined ? [] : [closedBefore];
	const where = `b.owner_id IN (SELECT value FROM json_each(?)) AND b.goal_round = ${CURRENT_GOAL_ROUND}${closed}`;
	return [
		db
			.prepare(
				`SELECT b.owner_id, b.pick, COUNT(*) AS n FROM bets b JOIN goals g ON g.user_id = b.owner_id
				 WHERE ${where} GROUP BY b.owner_id, b.pick`,
			)
			.bind(ids, ...closedArgs),
		db
			.prepare(
				`SELECT owner_id, display_name FROM (
				   SELECT b.owner_id, u.display_name, ROW_NUMBER() OVER (PARTITION BY b.owner_id ORDER BY b.updated_at DESC) AS rn
				   FROM bets b JOIN goals g ON g.user_id = b.owner_id JOIN users u ON u.id = b.bettor_id
				   WHERE ${where} AND u.display_name <> ?
				 ) WHERE rn <= ? ORDER BY owner_id, rn`,
			)
			.bind(ids, ...closedArgs, DEFAULT_DISPLAY_NAME, MAX_BETTOR_NAMES),
	];
}

/** betStatusStmts 결과 → 사람별 베팅 현황. 건 사람이 없으면 넣지 않는다(문구에 베팅 얘기를 빼려고). */
export function betStatusesOf(counts: D1Result<unknown> | undefined, names: D1Result<unknown> | undefined): Map<string, BetStatus> {
	const statuses = new Map<string, BetStatus & { bettorNames: string[] }>();
	for (const c of (counts?.results ?? []) as { owner_id: string; pick: "success" | "fail"; n: number }[]) {
		const s = statuses.get(c.owner_id) ?? { success: 0, fail: 0, bettorNames: [] };
		s[c.pick] = c.n;
		statuses.set(c.owner_id, s);
	}
	for (const n of (names?.results ?? []) as { owner_id: string; display_name: string }[]) {
		statuses.get(n.owner_id)?.bettorNames.push(n.display_name);
	}
	return statuses;
}

// ── 사전 생성 ───────────────────────────────────────────

/** 사전 생성 후보 + 문구 재료(목표 문장) */
export interface PregenCandidateRow extends PregenCandidate {
	goal: string;
}

interface CandidateDbRow {
	user_id: string;
	goal: string;
	start_date: string;
	end_date: string;
	last_seen: string;
	status: PregenStatus;
	attempts: number;
}

/**
 * 오늘 사전 생성 후보. 조건은 plan.ts 의 isPregenTarget 과 같다(호출하는 쪽에서 한 번 더 거른다).
 * 체크한 사람은 checks 를 붙여 빼므로 checkedToday 는 항상 false. 오늘을 실패로 남긴 사람은 문구를 이미 받아 뺀다.
 * 다른 실행이 잡고 있는 사람(claimed_at 이 claimStaleBefore 보다 뒤)은 빼서 다른 사람에게 자리를 준다.
 */
export async function listPregenCandidates(
	db: D1Database,
	today: string,
	limit: number,
	claimStaleBefore: number,
): Promise<PregenCandidateRow[]> {
	if (limit <= 0) return [];
	const { results } = await db
		.prepare(
			`SELECT g.user_id, g.text AS goal, g.start_date, g.end_date, s.judge_date AS last_seen,
			        COALESCE(p.status, 'none') AS status, COALESCE(p.attempts, 0) AS attempts
			 FROM last_seen s
			 JOIN goals g ON g.user_id = s.user_id
			 LEFT JOIN checks c ON c.user_id = s.user_id AND c.judge_date = ?1
			 LEFT JOIN pregen_copies p ON p.user_id = s.user_id AND p.judge_date = ?1
			 WHERE s.judge_date >= ?2
			   AND g.start_date <= ?1 AND g.end_date >= ?1
			   AND c.user_id IS NULL
			   AND NOT EXISTS (SELECT 1 FROM day_fails f WHERE f.user_id = s.user_id AND f.judge_date = ?1)
			   AND COALESCE(p.status, 'none') IN ('none', 'failed')
			   AND COALESCE(p.attempts, 0) < ?3
			   AND (p.claimed_at IS NULL OR p.claimed_at <= ?5)
			 ORDER BY s.judge_date DESC, attempts ASC, g.user_id ASC
			 LIMIT ?4`,
		)
		.bind(today, addDays(today, -PREGEN_ACTIVE_DAYS), PREGEN_MAX_ATTEMPTS, limit, claimStaleBefore)
		.all<CandidateDbRow>();
	return results.map((r) => ({
		userId: r.user_id,
		goal: r.goal,
		startDate: r.start_date,
		endDate: r.end_date,
		lastSeenDate: r.last_seen,
		checkedToday: false,
		pregen: { status: r.status, attempts: r.attempts },
	}));
}

/**
 * 사전 생성 대상을 처리 중으로 잡는다. 실제로 잡힌 user_id 만 돌려준다.
 * 겹친 실행이 같은 사람을 골랐어도 D1 은 쓰기를 하나씩 처리하므로 한쪽만 잡힌다.
 * 조건(아직 문구 없음·재시도 상한 전·안 잡혔거나 오래됨)을 쓰는 순간 다시 확인한다.
 */
export async function claimPregenTargets(
	db: D1Database,
	judgeDate: string,
	userIds: readonly string[],
	now: number,
	claimStaleBefore: number,
): Promise<Set<string>> {
	if (userIds.length === 0) return new Set();
	const { results } = await db
		.prepare(
			`INSERT INTO pregen_copies (user_id, judge_date, status, attempts, updated_at, claimed_at)
			 SELECT value, ?1, 'none', 0, ?2, ?2 FROM json_each(?3) WHERE true
			 ON CONFLICT(user_id, judge_date) DO UPDATE SET claimed_at = excluded.claimed_at
			 WHERE pregen_copies.status IN ('none', 'failed')
			   AND pregen_copies.attempts < ?4
			   AND (pregen_copies.claimed_at IS NULL OR pregen_copies.claimed_at <= ?5)
			 RETURNING user_id`,
		)
		.bind(judgeDate, now, JSON.stringify(userIds), PREGEN_MAX_ATTEMPTS, claimStaleBefore)
		.all<{ user_id: string }>();
	return new Set(results.map((r) => r.user_id));
}

/**
 * 사전 생성 상태 저장. 문구는 성공했을 때만 넘긴다(안 넘기면 저장된 문구는 그대로 두고 상태만 바꾼다).
 * goal 은 AI 에 넣은 목표 문구. AI 를 부르는 사이 목표를 고쳤으면(PUT /api/goal 이 오늘 행을 지운다)
 * 지금 목표와 달라 저장하지 않는다. 행이 없으니 다음 실행이 새 목표로 다시 만든다.
 */
export function savePregenStmt(
	db: D1Database,
	userId: string,
	judgeDate: string,
	goal: string,
	state: PregenState,
	copies: { praise: CopyText; roast: CopyText } | null,
	now: number,
): D1PreparedStatement {
	return db
		.prepare(
			`INSERT INTO pregen_copies (user_id, judge_date, status, attempts, praise_json, roast_json, updated_at)
			 SELECT ?, ?, ?, ?, ?, ?, ? FROM goals WHERE user_id = ? AND text = ?
			 ON CONFLICT(user_id, judge_date) DO UPDATE SET
			   status = excluded.status,
			   attempts = excluded.attempts,
			   praise_json = COALESCE(excluded.praise_json, pregen_copies.praise_json),
			   roast_json = COALESCE(excluded.roast_json, pregen_copies.roast_json),
			   updated_at = excluded.updated_at,
			   claimed_at = NULL`,
		)
		.bind(
			userId,
			judgeDate,
			state.status,
			state.attempts,
			copies ? JSON.stringify(copies.praise) : null,
			copies ? JSON.stringify(copies.roast) : null,
			now,
			userId,
			goal,
		);
}

// ── 문구 생성 잡기(/api/copy 동시 요청) ─────────────────

/**
 * 그 사람의 그날 문구를 만들 차례를 잡는다. 이미 다른 요청이 잡았고 오래되지 않았으면 false.
 * D1 은 쓰기를 하나씩 처리하므로 동시에 두 요청이 와도 한쪽만 잡힌다.
 */
export async function claimCopy(db: D1Database, userId: string, judgeDate: string, now: number, staleBefore: number): Promise<boolean> {
	const row = await db
		.prepare(
			`INSERT INTO copy_claims (user_id, judge_date, claimed_at) VALUES (?1, ?2, ?3)
			 ON CONFLICT(user_id, judge_date) DO UPDATE SET claimed_at = excluded.claimed_at
			 WHERE copy_claims.claimed_at <= ?4
			 RETURNING user_id`,
		)
		.bind(userId, judgeDate, now, staleBefore)
		.first<{ user_id: string }>();
	return row !== null;
}

export function releaseCopyClaimStmt(db: D1Database, userId: string, judgeDate: string): D1PreparedStatement {
	return db.prepare("DELETE FROM copy_claims WHERE user_id = ? AND judge_date = ?").bind(userId, judgeDate);
}

export function getPregenCopyStmt(db: D1Database, userId: string, judgeDate: string): D1PreparedStatement {
	return db
		.prepare("SELECT praise_json, roast_json FROM pregen_copies WHERE user_id = ? AND judge_date = ? AND status = 'done'")
		.bind(userId, judgeDate);
}

/** 저장된 JSON 을 CopyText 로. 깨졌으면 없는 것으로 본다. */
export function parseCopyTextJson(json: string | null | undefined): CopyText | undefined {
	if (!json) return undefined;
	try {
		const v: unknown = JSON.parse(json);
		if (typeof v !== "object" || v === null || typeof (v as { text?: unknown }).text !== "string") return undefined;
		return v as CopyText;
	} catch {
		return undefined;
	}
}

export function addPregenMetricsStmt(db: D1Database, judgeDate: string, m: PregenMetrics): D1PreparedStatement {
	return db
		.prepare(
			`INSERT INTO pregen_metrics (judge_date, processed, succeeded, failed, blocked, skipped, timeout, ai_error, bad_output, ai_calls)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			 ON CONFLICT(judge_date) DO UPDATE SET
			   processed = processed + excluded.processed,
			   succeeded = succeeded + excluded.succeeded,
			   failed = failed + excluded.failed,
			   blocked = blocked + excluded.blocked,
			   skipped = skipped + excluded.skipped,
			   timeout = timeout + excluded.timeout,
			   ai_error = ai_error + excluded.ai_error,
			   bad_output = bad_output + excluded.bad_output,
			   ai_calls = ai_calls + excluded.ai_calls`,
		)
		.bind(
			judgeDate,
			m.processed,
			m.succeeded,
			m.failed,
			m.blocked,
			m.skipped,
			m.timeout,
			m.aiError,
			m.badOutput,
			m.aiCalls,
		);
}

// ── 보여준 문구 ─────────────────────────────────────────

interface CopyTextDbRow {
	text: string;
	image_id: string | null;
	meme_top: string | null;
	meme_bottom: string | null;
}

interface CopyDbRow extends CopyTextDbRow {
	kind: CopyKind;
	source: CopyResult["source"];
	reason: string | null;
	style: CopyResult["style"] | null;
}

export function getStoredCopyStmt(db: D1Database, userId: string, judgeDate: string): D1PreparedStatement {
	return db
		.prepare(
			"SELECT kind, text, image_id, meme_top, meme_bottom, source, reason, style FROM copies WHERE user_id = ? AND judge_date = ?",
		)
		.bind(userId, judgeDate);
}

export function toCopyResult(r: CopyDbRow): CopyResult {
	return {
		...toCopyText(r),
		kind: r.kind,
		source: r.source,
		...(r.reason ? { reason: r.reason as NonNullable<CopyResult["reason"]> } : {}),
		...(r.style ? { style: r.style } : {}),
	};
}

function toCopyText(r: CopyTextDbRow): CopyText {
	return {
		text: r.text,
		...(r.image_id
			? {
					meme: {
						memeId: r.image_id,
						...(r.meme_top ? { top: r.meme_top } : {}),
						...(r.meme_bottom ? { bottom: r.meme_bottom } : {}),
					},
				}
			: {}),
	};
}

export async function getStoredCopy(db: D1Database, userId: string, judgeDate: string): Promise<CopyResult | undefined> {
	const row = await getStoredCopyStmt(db, userId, judgeDate).first<CopyDbRow>();
	return row ? toCopyResult(row) : undefined;
}

/** 사람마다 그 판정일 전에 본 문구를 최근 것부터 RECENT_COPY_LIMIT 개. 결과는 recentCopiesOf 로 묶는다. */
export function recentCopiesStmt(db: D1Database, userIds: readonly string[], judgeDate: string): D1PreparedStatement {
	return db
		.prepare(
			`SELECT user_id, text, image_id, meme_top, meme_bottom FROM (
			   SELECT user_id, judge_date, text, image_id, meme_top, meme_bottom,
			          ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY judge_date DESC) AS rn
			   FROM copies WHERE user_id IN (SELECT value FROM json_each(?)) AND judge_date < ?
			 ) WHERE rn <= ? ORDER BY user_id, rn`,
		)
		.bind(JSON.stringify(userIds), judgeDate, RECENT_COPY_LIMIT);
}

export function recentCopiesOf(result: D1Result<unknown> | undefined): Map<string, CopyText[]> {
	const map = new Map<string, CopyText[]>();
	for (const r of (result?.results ?? []) as (CopyTextDbRow & { user_id: string })[]) {
		map.set(r.user_id, [...(map.get(r.user_id) ?? []), toCopyText(r)]);
	}
	return map;
}

/** 1인 1판정일 1문구. 이미 있으면 덮어쓰지 않는다(동시에 두 요청이 와도 먼저 저장된 것이 남는다). */
export function saveCopyStmt(
	db: D1Database,
	userId: string,
	judgeDate: string,
	copy: CopyResult,
	now: number,
): D1PreparedStatement {
	return db
		.prepare(
			`INSERT OR IGNORE INTO copies (user_id, judge_date, kind, text, image_id, fallback, created_at, source, reason, meme_top, meme_bottom, style)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		)
		.bind(
			userId,
			judgeDate,
			copy.kind,
			copy.text,
			copy.meme?.memeId ?? null,
			copy.source === "ai" ? 0 : 1,
			now,
			copy.source,
			copy.reason ?? null,
			copy.meme?.top ?? null,
			copy.meme?.bottom ?? null,
			copy.style ?? null,
		);
}

export type { CopyDbRow };
