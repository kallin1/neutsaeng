-- 0009_share_link_unique: 사람마다 공유 링크는 하나. 목표를 등록할 때 만들고, 이미 목표가 있는 사람은 여기서 채운다.
-- 채우는 ID 는 무작위 11바이트 hex(22자)라 공유 ID 형식 검사(^[A-Za-z0-9_-]{22}$)를 통과한다.
-- 코드 배포 전후 어느 때 적용해도 된다(빠진 링크는 GET /api/share 가 만든다).
INSERT INTO share_links (id, user_id, created_at)
SELECT hex(randomblob(11)), g.user_id, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)
FROM goals g
WHERE NOT EXISTS (SELECT 1 FROM share_links s WHERE s.user_id = g.user_id);

-- UNIQUE 인덱스가 user_id 조회도 맡으므로 기존 일반 인덱스는 지운다.
DROP INDEX idx_share_links_user_id;
CREATE UNIQUE INDEX uq_share_links_user_id ON share_links(user_id);
