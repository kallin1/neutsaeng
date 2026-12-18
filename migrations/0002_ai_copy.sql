-- 0002_ai_copy: AI 문구(사전 생성·보여준 문구 출처·접속일·지표)

-- 마지막 접속 판정일(사전 생성 대상 선정용). 로그인한 요청에서 날짜가 바뀔 때만 쓴다.
CREATE TABLE last_seen (
  user_id    TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  judge_date TEXT NOT NULL
);
CREATE INDEX idx_last_seen_judge_date ON last_seen(judge_date);

-- 사전 생성 문구(1인 1판정일). praise_json·roast_json 은 {"text": "...", "meme": {...}} JSON.
CREATE TABLE pregen_copies (
  user_id     TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  judge_date  TEXT    NOT NULL,
  status      TEXT    NOT NULL CHECK (status IN ('none', 'done', 'failed', 'blocked')),
  attempts    INTEGER NOT NULL DEFAULT 0,
  praise_json TEXT,
  roast_json  TEXT,
  updated_at  INTEGER NOT NULL,
  PRIMARY KEY (user_id, judge_date)
);

-- 보여준 문구의 출처·대체 이유·짤 자막
ALTER TABLE copies ADD COLUMN source TEXT NOT NULL DEFAULT 'common' CHECK (source IN ('ai', 'spare', 'common'));
ALTER TABLE copies ADD COLUMN reason TEXT;
ALTER TABLE copies ADD COLUMN meme_top TEXT;
ALTER TABLE copies ADD COLUMN meme_bottom TEXT;

-- 사전 생성 운영 지표(판정일별 누적). 사용자 정보는 넣지 않는다.
CREATE TABLE pregen_metrics (
  judge_date TEXT    PRIMARY KEY,
  processed  INTEGER NOT NULL DEFAULT 0,
  succeeded  INTEGER NOT NULL DEFAULT 0,
  failed     INTEGER NOT NULL DEFAULT 0,
  blocked    INTEGER NOT NULL DEFAULT 0,
  skipped    INTEGER NOT NULL DEFAULT 0,
  timeout    INTEGER NOT NULL DEFAULT 0,
  ai_error   INTEGER NOT NULL DEFAULT 0,
  bad_output INTEGER NOT NULL DEFAULT 0,
  ai_calls   INTEGER NOT NULL DEFAULT 0
);
