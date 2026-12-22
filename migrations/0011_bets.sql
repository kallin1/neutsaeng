-- 0011_bets: 공유 링크 주인의 목표에 건 베팅. (주인, 건 사람, 목표 회차)마다 1번이고 베팅 마감 전까지 바꿀 수 있다.
-- created_at 은 처음 건 시각이고, updated_at 은 마지막으로 걸거나 바꾼 시각이다.
-- goal_round 는 건 때의 목표(0 = 처음 목표, 1 = 고친 목표). 지금 회차보다 작으면 '목표 바뀜' 기록이라 적중 계산에서 뺀다.
-- 건 사람이 탈퇴하면 이름 없이 남기려고 bettor_id 를 NULL 로 두고, 그래서 기본키 대신 UNIQUE 를 쓴다.
CREATE TABLE bets (
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  bettor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  goal_round INTEGER NOT NULL CHECK (goal_round IN (0, 1)),
  pick TEXT NOT NULL CHECK (pick IN ('success', 'fail')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (owner_id, bettor_id, goal_round),
  CHECK (bettor_id <> owner_id)
);
-- 탈퇴 SET NULL 이 bettor_id 로 찾는다(owner_id 는 UNIQUE 앞부분이라 따로 두지 않는다).
CREATE INDEX idx_bets_bettor_id ON bets(bettor_id);
