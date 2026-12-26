-- 0017_day_fails: 마감 전에 본인이 "오늘은 실패"라고 남긴 날. 돌려까기를 다음 날까지 기다리지 않고 바로 보여주려고 둔다.
-- 판정이 아니다. 판정은 cron 이 체크 유무로만 확정하고, 여기 있는 날은 체크를 받지 않아 실패가 된다.
CREATE TABLE day_fails (
  user_id    TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  judge_date TEXT    NOT NULL,
  failed_at  INTEGER NOT NULL,
  PRIMARY KEY (user_id, judge_date)
);
