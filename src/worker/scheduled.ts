import { addDays, judgeDateOf } from "../shared/day.ts";
import { aiDepsFromEnv } from "./ai/deps.ts";
import { runPregen } from "./ai/pregen.ts";
import { JUDGE_CRON, PREGEN_CRON } from "./crons.ts";
import type { AppEnv } from "./env.ts";

/** cron 표현식으로 어떤 작업인지 나눈다(cloudflare.config.ts 의 triggers 와 같은 값). */
export async function handleScheduled(controller: ScheduledController, env: AppEnv): Promise<void> {
	switch (controller.cron) {
		case JUDGE_CRON:
			return runJudge(controller);
		case PREGEN_CRON:
			return runPregenCron(controller, env);
		default:
			console.warn(JSON.stringify({ event: "scheduled.unknown_cron", cron: controller.cron }));
	}
}

/**
 * 매일 KST 04:05 (UTC 19:05) 실행 — 직전 판정일을 확정한다.
 */
async function runJudge(controller: ScheduledController): Promise<void> {
	// 실행 시각의 판정일은 "막 시작된 날"이므로 하루 전이 확정 대상.
	const judgeDate = addDays(judgeDateOf(new Date(controller.scheduledTime)), -1);
	console.log(JSON.stringify({ event: "judge.start", judgeDate, cron: controller.cron }));

	// TODO: 그 판정일에 참여 중인 사용자마다 judgments 에 success(0|1) 기록 (checks 유무, 서버 저장 시각 기준)
	// TODO: 시즌 마지막 날(12/31) 확정 후 results 집계 + 베팅 적중 집계 → 1/1 04:00 이후 공개
	// TODO: 멱등성 — 같은 judgeDate 로 다시 돌아도 결과가 같아야 한다(INSERT OR IGNORE 등)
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
