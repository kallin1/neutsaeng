-- 0010_views: 로그인한 사람이 남의 공유 링크를 처음 연 기록
CREATE TABLE views (
  viewer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  first_viewed_at INTEGER NOT NULL,
  PRIMARY KEY (viewer_id, owner_id),
  CHECK (viewer_id <> owner_id)
);
-- 탈퇴 CASCADE 가 owner_id 로 찾는다(viewer_id 는 기본키 앞부분이라 따로 두지 않는다).
CREATE INDEX idx_views_owner_id ON views(owner_id);
