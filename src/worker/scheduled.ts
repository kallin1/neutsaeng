import { addDays, judgeDateOf } from "../shared/day.ts";
import type { AppEnv } from "./env.ts";

/**
 * 매일 KST 04:05 (UTC 19:05) 실행 — 직전 판정일을 확정한다.
 */
export async function handleScheduled(controller: ScheduledController, _env: AppEnv): Promise<void> {
	// 실행 시각의 판정일은 "막 시작된 날"이므로 하루 전이 확정 대상.
	const judgeDate = addDays(judgeDateOf(new Date(controller.scheduledTime)), -1);
	console.log(JSON.stringify({ event: "judge.start", judgeDate, cron: controller.cron }));

	// TODO: 그 판정일에 참여 중인 사용자마다 judgments 에 success(0|1) 기록 (checks 유무, 서버 저장 시각 기준)
	// TODO: 사전 생성 cron(`* 0-8 * * *`, 한국 09:00~18:00)을 추가하고 controller.cron 으로 판정 작업과 나눈다.
	//       참여 기간 중이고 그날 아직 체크하지 않았으며 마지막 접속 판정일이 그제 이후인 사용자를 최근 접속순으로 나눠서(실행 1회의 외부 호출·D1 쿼리 한도 안에서), 호출 1회에 그날의 성공·실패 문구.
	//       실패한 사용자는 다음 실행에서 다시(재시도 상한). 판정 확정 때 실패자 문구를 일괄 생성하지 않는다.
	// TODO: 시즌 마지막 날(12/31) 확정 후 results 집계 + 베팅 적중 집계 → 1/1 04:00 이후 공개
	// TODO: 멱등성 — 같은 judgeDate 로 다시 돌아도 결과가 같아야 한다(INSERT OR IGNORE 등)
}
