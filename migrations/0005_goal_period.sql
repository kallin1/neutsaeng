-- 0005_goal_period: 베팅 마감일은 등록 때 계산해 저장하고, 마감일에 목표를 고치면 하루 늘린다.
-- 참여 1일이면 베팅과 목표 수정이 없어 NULL. edited_at 은 목표를 고친 시각이고, NULL 이면 아직 안 고쳤다.
ALTER TABLE goals ADD COLUMN bet_deadline_date TEXT;
ALTER TABLE goals ADD COLUMN edited_at INTEGER;

-- 이 마이그레이션 전에 등록된 목표도 같은 규칙(goalPeriodFrom)으로 마감일을 채운다.
-- 참여 일수 n = end - start + 1, 마감일 = start + (n/2 내림 - 1)일. n = 1 이면 NULL 그대로.
UPDATE goals
SET bet_deadline_date = date(start_date, printf('+%d days', (CAST(julianday(end_date) - julianday(start_date) AS INTEGER) + 1) / 2 - 1))
WHERE bet_deadline_date IS NULL AND end_date > start_date;
