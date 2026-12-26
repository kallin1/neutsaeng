-- 0016_card_opened: 칭찬·돌려까기 카드를 눌러 열었는지 계정에 둔다.
-- 브라우저에만 두면 다른 브라우저로 로그인했을 때 이미 본 카드가 홈에서 다시 뜬다.
-- 적용 전에 연 카드는 서버가 알 수 없어 0 으로 시작한다.
ALTER TABLE copies ADD COLUMN opened INTEGER NOT NULL DEFAULT 0 CHECK (opened IN (0, 1));
