-- 0001_init: 초기 스키마
-- 규칙: 시각은 INTEGER(epoch ms), 판정일은 TEXT(YYYY-MM-DD, 한국 날짜·새벽 2시 경계)
-- 베팅·응원 테이블은 아직 미정이라 만들지 않는다.

PRAGMA foreign_keys = ON;

-- 사용자
CREATE TABLE users (
  id           TEXT    PRIMARY KEY,
  display_name TEXT    NOT NULL,
  created_at   INTEGER NOT NULL
);

-- 소셜 로그인 계정 연결
CREATE TABLE accounts (
  provider         TEXT NOT NULL CHECK (provider IN ('kakao', 'google')),
  provider_user_id TEXT NOT NULL,
  user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (provider, provider_user_id)
);
CREATE INDEX idx_accounts_user_id ON accounts(user_id);

-- 리프레시 세션 (토큰 원문은 저장하지 않고 해시만)
CREATE TABLE refresh_sessions (
  token_hash TEXT    PRIMARY KEY,
  user_id    TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  issued_at  INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX idx_refresh_sessions_user_id ON refresh_sessions(user_id);

-- 목표 (1인 1목표)
CREATE TABLE goals (
  user_id    TEXT    PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  text       TEXT    NOT NULL,
  start_date TEXT    NOT NULL, -- 판정일
  end_date   TEXT    NOT NULL, -- 판정일
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- 체크 (하루 1회)
CREATE TABLE checks (
  user_id    TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  judge_date TEXT    NOT NULL,
  checked_at INTEGER NOT NULL,
  note       TEXT,
  PRIMARY KEY (user_id, judge_date)
);

-- 판정 결과 (cron 이 확정)
CREATE TABLE judgments (
  user_id    TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  judge_date TEXT    NOT NULL,
  success    INTEGER NOT NULL CHECK (success IN (0, 1)),
  PRIMARY KEY (user_id, judge_date)
);

-- 문구 (1인 1일 1문구)
CREATE TABLE copies (
  user_id    TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  judge_date TEXT    NOT NULL,
  kind       TEXT    NOT NULL CHECK (kind IN ('praise', 'roast')),
  text       TEXT    NOT NULL,
  image_id   TEXT,
  fallback   INTEGER NOT NULL DEFAULT 0 CHECK (fallback IN (0, 1)),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, judge_date)
);

-- 시즌 결과
CREATE TABLE results (
  user_id      TEXT    PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  success_days INTEGER NOT NULL,
  joined_days  INTEGER NOT NULL,
  computed_at  INTEGER NOT NULL
);

-- 공유 링크 (id 는 무작위 문자열)
CREATE TABLE share_links (
  id         TEXT    PRIMARY KEY,
  user_id    TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_share_links_user_id ON share_links(user_id);

-- 서비스 전체 하루 AI 호출 수 (AI_DAILY_CAP 비교용)
CREATE TABLE ai_usage (
  judge_date TEXT    PRIMARY KEY,
  calls      INTEGER NOT NULL DEFAULT 0
);
