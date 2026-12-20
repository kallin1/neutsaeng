// cron 표현식(UTC). cloudflare.config.ts 의 triggers 와 scheduled.ts 의 분기가 같은 값을 쓰도록 여기서만 정의한다.
// cloudflare.config.ts 가 이 파일을 읽으므로 다른 모듈을 import 하지 않는다.

/** 판정 확정: 매일 UTC 19:05 = 한국 04:05. 직전 판정일을 확정한다. */
export const JUDGE_CRON = "5 19 * * *";

/** 문구 사전 생성: UTC 00:00~08:59 매분 = 한국 09:00~17:59. */
export const PREGEN_CRON = "* 0-8 * * *";
