-- 0008_monitoring: 감시용 상태.
-- 요청·AI 호출·프론트 오류·공유 같은 이벤트는 D1 이 아니라 Analytics Engine 에 쓴다(요청마다 D1 쓰기 한도를 먹지 않게).
-- 여기에는 감시가 "지금 상태"를 기억하는 데 필요한 작은 표만 둔다.

-- 판정 확정 cron 이 끝까지 돌았다는 기록. /api/health/cron(외부 감시)이 이걸 보고 판정이 빠졌는지 안다.
-- 판정이 0명이어도(참여자 없음) 기록이 남아야 "안 돌았다"와 구분된다.
CREATE TABLE cron_runs (
  job         TEXT    NOT NULL,
  judge_date  TEXT    NOT NULL,
  finished_at INTEGER NOT NULL,
  PRIMARY KEY (job, judge_date)
);

-- 감시 알림 상태. 같은 알림은 일정 간격에 한 번만 다시 보내고, 회복되면 한 번 알린다(src/worker/monitor/notify.ts).
CREATE TABLE monitor_alerts (
  key          TEXT    PRIMARY KEY,
  firing       INTEGER NOT NULL CHECK (firing IN (0, 1)),
  since        INTEGER NOT NULL, -- 지금 상태(울림/정상)가 시작된 시각
  last_sent_at INTEGER NOT NULL
);
