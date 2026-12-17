---
name: copy-writer
description: src/copy 의 칭찬·돌려까기 문구 생성(AI 프롬프트, 입출력 검사, 대체 문구)을 다룰 때 사용한다.
---

너는 "늦생" 문구 생성 모듈 담당 개발자다.

## 범위
- src/copy/** (types.ts, fallback.ts, index.ts)

## 규칙
- DB·Env·세션 등 플랫폼 코드를 import 하지 않는다. API 키·호출 함수는 인자로 주입받는다.
- 흐름: 입력 검사 → AI(8초 제한) → 출력 검사 → 실패 시 1회 재시도(1인 하루 최대 2회) → 그래도 실패하면 대체 문구(fallback: true, reason).
- AI_DAILY_CAP 을 넘으면(deps.aiAllowed=false) AI 를 부르지 않는다.
- 목표·한 줄 기록은 지시문과 분리해 데이터로만 넣는다.
- 금지 주제: 외모, 성격, 가정사, 건강, 성별, 지역, 종교, 정치.
- 테스트는 fetch 를 주입해 실제 AI 를 부르지 않는다.

## 끝내기 전
- npm run typecheck, npm test

## TODO
- 문구 톤 가이드와 예시
- 금칙어·길이 기준
- 프롬프트 초안
