-- 0007_copy_style: 한 줄 기록이 있는 칭찬을 어떤 스타일로 만들었는지 남긴다(재현·확인용).
-- note: 기록을 중심 재료로 / meme: 기록 대신 밈으로만. 기록이 없거나 AI 문구가 아니면 NULL.
ALTER TABLE copies ADD COLUMN style TEXT CHECK (style IN ('note', 'meme'));
