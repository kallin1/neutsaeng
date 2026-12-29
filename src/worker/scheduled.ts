import { addDays, judgeDateOf, SEASON_LAST_DAY } from "../shared/day.ts";
import { aiDepsFromEnv } from "./ai/deps.ts";
import { runPregen } from "./ai/pregen.ts";
import { type CronJob, describeError, notifyCronFailure } from "./alert.ts";
import type { AppEnv } from "./env.ts";
import { judgeDay } from "./judge.ts";
import { runMonitor } from "./monitor/run.ts";

/** cron 표현식으로 어떤 작업인지 나눈다. 표현식은 cloudflare.config.ts 가 트리거와 env 에 같은 값으로 넣는다. */
export async function handleScheduled(controller: ScheduledController, env: AppEnv): Promise<void> {
	switch (controller.cron) {
		case env.JUDGE_CRON: {
			// 실행 시각의 판정일은 "막 시작된 날"이므로 하루 전이 확정 대상.
			// 실행이 늦게 시작돼도 예약된 시각으로 계산한다.
			const judgeDate = addDays(judgeDateOf(new Date(controller.scheduledTime)), -1);
			return runJob("judge", judgeDate, controller, env, () => runJudge(judgeDate, controller, env));
		}
		case env.PREGEN_CRON: {
			const judgeDate = judgeDateOf(new Date(controller.scheduledTime));
			return runJob("pregen", judgeDate, controller, env, () => runPregenCron(controller, env));
		}
		case env.MONITOR_CRON: {
			const now = new Date(controller.scheduledTime);
			return runJob("monitor", judgeDateOf(now), controller, env, async () => {
				await runMonitor(env, now);
			});
		}
		default:
			console.warn(JSON.stringify({ event: "scheduled.unknown_cron", cron: controller.cron }));
	}
}

/**
 * 작업마다 따로 감싸 실패를 디스코드로 알린다(같은 에러는 묶어서 한 번만).
 * 알린 뒤 에러를 다시 던져 Cloudflare 로그에도 실패한 실행으로 남긴다.
 */
async function runJob(
	job: CronJob,
	judgeDate: string,
	controller: ScheduledController,
	env: AppEnv,
	work: () => Promise<void>,
): Promise<void> {
	try {
		await work();
	} catch (error) {
		console.error(JSON.stringify({ event: "cron.failed", job, judgeDate, error: describeError(error) }));
		await notifyCronFailure(env.DB, env.ALERT_WEBHOOK_URL, {
			job,
			judgeDate,
			scheduledTime: controller.scheduledTime,
			error,
		});
		throw error;
	}
}

/**
 * 매일 KST 04:05~05:50 (UTC 19:05~20:50) 15분마다 실행 — 직전 판정일을 확정한다.
 * 첫 실행이 실패하면 뒤 실행이 다시 확정하고(판정은 멱등), 완료 기록이 남은 뒤의 실행은 건너뛴다.
 * 12/31 을 확정하는 날(1/1 04:05)엔 시즌 결과도 쓴다. 공개(1/1 04:00 이후)는 결과 API 가 맡는다.
 */
async function runJudge(judgeDate: string, controller: ScheduledController, env: AppEnv): Promise<void> {
	// 이미 끝난 판정일은 다시 돌지 않는다. 시즌 결과(computed_at)를 덮어쓰지 않고 D1 쿼리도 아낀다.
	// 일부러 다시 확정하려면 cron_runs 의 그 판정일 행을 지우고 돌린다.
	if (await hasCronRun(env.DB, "judge", judgeDate)) {
		console.log(JSON.stringify({ event: "judge.skipped", judgeDate, reason: "already_done" }));
		return;
	}
	const summary = await judgeDay(env.DB, judgeDate, controller.scheduledTime);
	// 시즌이 끝난 날은 판정하지 않으므로 맞춰 볼 것도 없다.
	const counts = judgeDate > SEASON_LAST_DAY ? { participants: 0, judged: 0 } : await countJudged(env.DB, judgeDate);
	console.log(JSON.stringify({ event: "judge.done", ...summary, ...counts }));
	// 판정 수가 참여자 수보다 적으면 실패로 던진다 → 디스코드 알림, 그리고 아래 완료 기록이 안 남아 /api/health/cron 도 실패.
	// 다시 돌리면(멱등) 빠진 사람만 채워진다.
	if (counts.judged < counts.participants) {
		throw new Error(`판정 수가 참여자 수보다 적음: 판정 ${counts.judged} / 참여 ${counts.participants}`);
	}
	await recordCronRun(env.DB, "judge", judgeDate, Date.now());
}

/** 그 판정일의 참여자 수와 판정 수. 판정 뒤 목표를 고친 사람은 양쪽에서 뺀다(빠진 판정을 가리지 않게). 하루 1번이라 표를 훑어도 된다. */
async function countJudged(db: D1Database, judgeDate: string): Promise<{ participants: number; judged: number }> {
	const row = await db
		.prepare(
			`SELECT (SELECT COUNT(*) FROM goals WHERE start_date <= ?1 AND end_date >= ?1) AS participants,
			        (SELECT COUNT(*) FROM judgments j JOIN goals g ON g.user_id = j.user_id
			          WHERE j.judge_date = ?1 AND g.start_date <= ?1 AND g.end_date >= ?1) AS judged`,
		)
		.bind(judgeDate)
		.first<{ participants: number; judged: number }>();
	return { participants: row?.participants ?? 0, judged: row?.judged ?? 0 };
}

async function hasCronRun(db: D1Database, job: "judge", judgeDate: string): Promise<boolean> {
	const row = await db
		.prepare("SELECT 1 AS done FROM cron_runs WHERE job = ? AND judge_date = ?")
		.bind(job, judgeDate)
		.first<{ done: number }>();
	return row !== null;
}

/** 판정이 끝까지 돌았다는 기록(/api/health/cron 이 보고, 뒤 판정 실행은 이걸 보고 건너뛴다). */
async function recordCronRun(db: D1Database, job: "judge", judgeDate: string, at: number): Promise<void> {
	await db
		.prepare(
			`INSERT INTO cron_runs (job, judge_date, finished_at) VALUES (?, ?, ?)
			 ON CONFLICT(job, judge_date) DO UPDATE SET finished_at = excluded.finished_at`,
		)
		.bind(job, judgeDate, at)
		.run();
}

/**
 * KST 09:00~17:57 3분마다 실행 — 그날 문구를 사전 생성한다.
 * 대상 고르기·재시도 상한·하루 호출 상한은 runPregen 이 맡는다.
 */
async function runPregenCron(controller: ScheduledController, env: AppEnv): Promise<void> {
	// 실행이 늦게 시작돼도 예약된 시각의 판정일로 처리한다.
	const now = new Date(controller.scheduledTime);
	const metrics = await runPregen(aiDepsFromEnv(env, now));
	console.log(JSON.stringify({ event: "pregen.done", judgeDate: judgeDateOf(now), ...metrics }));
}
