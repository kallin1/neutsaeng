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
	// TODO: 판정 뒤 새벽 예비 문구 생성 — 최근 48시간 접속자만, 어제 실패면 돌려까기 포함,
	//       한꺼번에 보내지 않고 나눠서 KST 07:00 전까지. 실패 시 1번 재시도. (나누는 방법은 세부 작업에서 정한다)
	// TODO: 시즌 마지막 날(12/31) 확정 후 results 집계 + 베팅 적중 집계 → 1/1 04:00 이후 공개
	// TODO: 멱등성 — 같은 judgeDate 로 다시 돌아도 결과가 같아야 한다(INSERT OR IGNORE 등)
}
