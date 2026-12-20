-- 0003_pregen_claim: 사전 생성 실행이 겹쳐도 같은 사용자를 두 번 부르지 않도록 처리 중 표시를 둔다.
-- AI 를 부르기 전에 이 시각을 적어 "잡고", 결과를 저장할 때 비운다.
-- 실행이 중간에 죽어 비워지지 않으면 일정 시간(pregen.ts PREGEN_CLAIM_TTL_MS)이 지나 다시 잡을 수 있다.
ALTER TABLE pregen_copies ADD COLUMN claimed_at INTEGER;
