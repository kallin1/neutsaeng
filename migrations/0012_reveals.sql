-- 0012_reveals: 목표 주인이 공유 링크 없이도 자기 목표를 보도록 허용한 사람의 기록이다.
-- 링크처럼 한 번 준 공개는 거두지 않고, 사람 단위라 목표를 고쳐도 그대로 둔다.
CREATE TABLE reveals (
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  viewer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  revealed_at INTEGER NOT NULL,
  PRIMARY KEY (owner_id, viewer_id),
  CHECK (owner_id <> viewer_id)
);
-- 탈퇴 CASCADE 와 나에게 공개한 사람 조회가 viewer_id 로 찾는다(owner_id 는 기본키 앞부분이라 따로 두지 않는다).
CREATE INDEX idx_reveals_viewer_id ON reveals(viewer_id);
