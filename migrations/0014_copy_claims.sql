-- 0014_copy_claims: 같은 사람의 같은 날 문구를 동시에 두 요청이 만들지 않도록 처리 중 표시를 둔다.
-- /api/copy 가 AI 를 부르기 전에 행을 넣어 "잡고", 문구를 저장할 때 지운다.
-- 요청이 중간에 죽어 지워지지 않으면 일정 시간(ai/copy.ts COPY_CLAIM_TTL_MS)이 지나 다시 잡을 수 있다.
CREATE TABLE copy_claims (
  user_id    TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  judge_date TEXT    NOT NULL,
  claimed_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, judge_date)
);
