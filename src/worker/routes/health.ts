// 외부 감시(UptimeRobot)가 5분마다 부르는 상태 확인. 로그인 없이 열리고, 숫자나 사용자 정보는 내보내지 않는다.
// 5분마다 불려서 D1 은 행을 거의 읽지 않게 한다(SELECT 1, 기본키로 1행).

import { addDays, judgeDateOf, SEASON_LAST_DAY } from "../../shared/day.ts";
import type { AppEnv } from "../env.ts";
import { json } from "../http.ts";
import { HEALTH_DB_TIMEOUT_MS, JUDGE_GRACE_MINUTES } from "../monitor/config.ts";

/** GET /api/health — Worker 가 뜨고 D1 이 답하면 200, D1 이 안 되면 503. */
export async function handleHealth(env: AppEnv, now = new Date()): Promise<Response> {
	const db = await pingDb(env.DB);
	if (db !== "ok") {
		console.error(JSON.stringify({ event: "health.db_failed", reason: db }));
		return json({ ok: false, error: "db_unavailable" }, { status: 503 });
	}
	return json({ ok: true, judgeDate: judgeDateOf(now) });
}

async function pingDb(db: D1Database): Promise<"ok" | "timeout" | "error"> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<"timeout">((resolve) => {
		timer = setTimeout(() => resolve("timeout"), HEALTH_DB_TIMEOUT_MS);
	});
	try {
		return await Promise.race([
			db
				.prepare("SELECT 1 AS ok")
				.first<{ ok: number }>()
				.then((r) => (r?.ok === 1 ? "ok" : "error")),
			timeout,
		]);
	} catch {
		return "error";
	} finally {
		clearTimeout(timer);
	}
}

export type CronHealth =
	| { ok: true; status: "ok" | "waiting_first_run"; expected: string }
	| { ok: false; status: "judge_missing" | "db_unavailable"; expected: string };

/**
 * 판정이 제때 확정됐는지. 판정 cron(04:05) 뒤 JUDGE_GRACE_MINUTES 가 지나면 직전 판정일 기록이 있어야 한다.
 * 기록(cron_runs)은 판정이 끝나고 참여자 수와 판정 수가 맞을 때만 쓴다(scheduled.ts).
 * 판정 기록이 하나도 없으면(이 기능 배포 직후) 첫 판정을 기다리는 중으로 본다.
 */
export async function checkCronHealth(db: D1Database, now: Date): Promise<CronHealth> {
	const expected = expectedJudgeDate(now);
	try {
		const row = await db
			.prepare("SELECT judge_date FROM cron_runs WHERE job = 'judge' ORDER BY judge_date DESC LIMIT 1")
			.first<{ judge_date: string }>();
		if (!row) return { ok: true, status: "waiting_first_run", expected };
		if (row.judge_date < expected) return { ok: false, status: "judge_missing", expected };
		return { ok: true, status: "ok", expected };
	} catch {
		return { ok: false, status: "db_unavailable", expected };
	}
}

/** 지금 이미 확정돼 있어야 할 가장 늦은 판정일. 시즌이 끝나면 마지막 날(12/31)에서 멈춘다. */
export function expectedJudgeDate(now: Date): string {
	const graceStart = new Date(now.getTime() - JUDGE_GRACE_MINUTES * 60_000);
	const date = addDays(judgeDateOf(graceStart), -1);
	return date > SEASON_LAST_DAY ? SEASON_LAST_DAY : date;
}

/** GET /api/health/cron — 판정이 빠졌으면 503. */
export async function handleCronHealth(env: AppEnv, now = new Date()): Promise<Response> {
	const h = await checkCronHealth(env.DB, now);
	if (!h.ok) console.error(JSON.stringify({ event: "health.cron_failed", ...h }));
	return json(h, { status: h.ok ? 200 : 503 });
}
