-- 0005_goal_period: 베팅 마감일은 등록 때 계산해 저장하고, 마감일에 목표를 고치면 하루 늘린다.
-- 참여 1일이면 베팅과 목표 수정이 없어 NULL. edited_at 은 목표를 고친 시각이고, NULL 이면 아직 안 고쳤다.
ALTER TABLE goals ADD COLUMN bet_deadline_date TEXT;
ALTER TABLE goals ADD COLUMN edited_at INTEGER;
