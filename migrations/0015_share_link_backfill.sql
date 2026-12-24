-- 0015_share_link_backfill: 0009 를 코드보다 먼저 적용한 사이에 등록한 목표는 공유 링크가 빠져 있어 여기서 채운다.
-- 링크는 목표 등록 때만 만들고 읽는 API 는 만들지 않으므로, 빈칸은 이 채우기로만 메운다.
-- 링크가 없는 사람만 넣어 다시 돌려도 안전하다. ID 형식은 0009 와 같다(무작위 11바이트 hex, 22자).
INSERT INTO share_links (id, user_id, created_at)
SELECT hex(randomblob(11)), g.user_id, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)
FROM goals g
WHERE NOT EXISTS (SELECT 1 FROM share_links s WHERE s.user_id = g.user_id);
