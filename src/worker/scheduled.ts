import { addDays, judgeDateOf } from "../shared/day.ts";
import type { AppEnv } from "./env.ts";

/**
 * 매일 KST 02:05 (UTC 17:05) 실행 — 직전 판정일을 확정한다.
 */
export async function handleScheduled(controller: ScheduledController, _env: AppEnv): Promise<void> {
	// 실행 시각의 판정일은 "막 시작된 날"이므로 하루 전이 확정 대상.
	const judgeDate = addDays(judgeDateOf(new Date(controller.scheduledTime)), -1);
	console.log(JSON.stringify({ event: "judge.start", judgeDate, cron: controller.cron }));

	// TODO: 목표 기간에 judgeDate 가 포함된 사용자마다 judgments 에 success(0|1) 기록 (checks 유무)
	// TODO: 실패한 사용자의 돌려까기 문구는 다음 접속 때 생성(copies) — 여기서는 만들지 않는다
	// TODO: 시즌 마지막 날 확정 후 results 집계
	// TODO: 멱등성 — 같은 judgeDate 로 다시 돌아도 결과가 같아야 한다(INSERT OR IGNORE 등)
}
