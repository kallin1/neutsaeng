-- 0013_result_bets: 시즌 결과에 지금 목표에 걸린 베팅 수를 성공·실패별로 둔다.
-- '목표 바뀜' 베팅은 빼고, 탈퇴한 친구가 건 베팅은 센다.
-- 적중 수는 시즌 성공 여부에 따라 둘 중 하나라서 따로 두지 않는다.
ALTER TABLE results ADD COLUMN bets_success INTEGER NOT NULL DEFAULT 0;
ALTER TABLE results ADD COLUMN bets_fail INTEGER NOT NULL DEFAULT 0;
