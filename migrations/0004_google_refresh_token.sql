-- 0004_google_refresh_token: 탈퇴 때 다시 로그인하지 않고 구글 연결을 해제하려고, 구글 리프레시 토큰을 암호화해 둔다.
-- 카카오는 어드민 키로 연결을 끊으므로 NULL.
ALTER TABLE accounts ADD COLUMN refresh_token_enc TEXT;
