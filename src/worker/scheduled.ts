import { addDays, judgeDateOf } from "../shared/day.ts";
import { aiDepsFromEnv } from "./ai/deps.ts";
import { runPregen } from "./ai/pregen.ts";
import { type CronJob, describeError, notifyCronFailure } from "./alert.ts";
import type { AppEnv } from "./env.ts";
import { judgeDay } from "./judge.ts";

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
 * 매일 KST 04:05 (UTC 19:05) 실행 — 직전 판정일을 확정한다.
 * 12/31 을 확정하는 날(1/1 04:05)엔 시즌 결과도 쓴다. 공개(1/1 04:00 이후)는 결과 API 가 맡는다.
 */
async function runJudge(judgeDate: string, controller: ScheduledController, env: AppEnv): Promise<void> {
	const summary = await judgeDay(env.DB, judgeDate, controller.scheduledTime);
	console.log(JSON.stringify({ event: "judge.done", ...summary }));
}

/**
 * KST 09:00~17:59 매분 실행 — 그날 문구를 사전 생성한다.
 * 대상 고르기·재시도 상한·하루 호출 상한은 runPregen 이 맡는다.
 */
async function runPregenCron(controller: ScheduledController, env: AppEnv): Promise<void> {
	// 실행이 늦게 시작돼도 예약된 시각의 판정일로 처리한다.
	const now = new Date(controller.scheduledTime);
	const metrics = await runPregen(aiDepsFromEnv(env, now));
	console.log(JSON.stringify({ event: "pregen.done", judgeDate: judgeDateOf(now), ...metrics }));
}
