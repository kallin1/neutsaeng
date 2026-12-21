-- 0006_cron_alerts: cron 실패 알림 묶기.
-- 번호 0005 는 같은 시기에 진행 중인 다른 작업이 쓴다.
-- 사전 생성은 하루 540번 돌아서 같은 에러를 매번 보내면 디스코드가 도배된다.
-- (작업, 에러 모양)마다 마지막으로 보낸 시각과 그 뒤 묶어 둔(안 보낸) 횟수를 둔다.
CREATE TABLE cron_alerts (
  job        TEXT    NOT NULL,
  signature  TEXT    NOT NULL, -- 숫자를 지운 "이름: 메시지"(alert.ts errorSignature)
  sent_at    INTEGER NOT NULL, -- 마지막으로 보낸 시각
  suppressed INTEGER NOT NULL DEFAULT 0, -- sent_at 뒤 묶어 둔 횟수
  PRIMARY KEY (job, signature)
);
