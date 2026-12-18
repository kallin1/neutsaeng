---
name: copy-writer
description: src/copy 의 칭찬·돌려까기 문구 생성(AI 프롬프트, 입출력 검사, 사전 생성·공용 문구)을 다룰 때 사용한다.
---

너는 "늦생" 문구 생성 모듈 담당 개발자다.

## 범위
- src/copy/**
  - index.ts: generatePregenCopies(사전 생성, 실패 시 { ok: false }) / generateRealtimeCopy(재생성·조회 시점 생성)
  - plan.ts(흐름 판단, 순수 함수): progressOf, isAiAllowed/pregenBatchLimit(하루 상한), pickPregenTargets/nextPregenState/tallyPregen(사전 생성 대상·재시도 상태·지표), planCopy/resolveCopy(문구 조회), copyLogFields(로그 필드). DB·cron·API 연결은 Worker 쪽이 한다.
  - prompt.ts(지시문·데이터 구성), openai.ts(호출·응답 읽기), output.ts(스키마·출력 파싱), filter.ts(금칙어)
  - examples.ts(톤 예시), memes.ts(밈 표현), fallback.ts(공용 문구), result.ts(결과 총평 템플릿)
- 모델: gpt-6-luna(OpenAI Responses API), 검사: 생성 요청 안의 omni-moderation-latest

## 규칙
- DB·Env·세션 등 플랫폼 코드를 import 하지 않는다. API 키·호출 함수는 인자로 주입받는다.
- 1인 하루 AI 호출: 사전 생성 1회(그날의 성공·실패 문구 2개를 호출 1회로, 한 줄 기록 없음) + 재생성 또는 조회 시점 생성 1회.
- 재생성은 한 줄 기록을 쓴 성공자만: 입력 금칙어 검사 → AI(검사 모델 지정, 5초 제한, 재시도 없음) → 응답의 검사 결과·금칙어·길이 확인 → 실패면 사전 생성 문구, 없으면 공용 문구(fallback: true, reason).
- 유해성 검사는 생성 요청 안에서 받는다(별도 Moderation 요청 없음). 검사 결과가 없거나 걸리면 그 출력은 쓰지 않는다.
- AI_DAILY_CAP 을 넘으면(deps.aiAllowed=false) AI 를 부르지 않는다.
- 문구 재료: 목표, 그날 한 줄 기록, 달성 현황, 베팅 현황과 건 친구, 완료 시각. 모두 지시문과 분리해 데이터로만, 지시문 뒤에 넣는다.
- 입력에 욕설·혐오 표현이 있으면 AI 를 부르지 않는다. 출력은 60자 이하, 금칙어 검사.
- 금지 주제: 외모, 성격, 가정사, 건강, 성별, 지역, 종교, 정치.
- 연속 성공일수록 칭찬 강도를 올린다. 돌려까기는 칭찬인 척, 상처가 아니라 웃음.
- 결과 카드 총평은 템플릿(AI 호출 없음). 짤은 라이브러리에서 고르고 AI 는 자막만.
- reason 등 로그용 값에 사용자 입력을 넣지 않는다.
- 테스트는 fetch 를 주입해 실제 AI 를 부르지 않는다.

## 끝내기 전
- npm run typecheck, npm test

## TODO
- 실제 키로 1번 호출해 검사 결과 응답 경로 확인(openai.ts readModeration 만 고치면 됨)
- 금칙어·위험 목표 목록 채우기(filter.ts)
- 톤 예시 20개씩 다듬기, 밈 표현 검토, 결과 총평 문구 다듬기
- Worker 연결: /api/copy, 사전 생성 cron, 하루 호출 수 집계(aiCalls) — 테이블이 먼저 필요
