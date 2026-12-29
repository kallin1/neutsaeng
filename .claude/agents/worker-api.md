---
name: worker-api
description: src/worker 의 API·인증·공유 라우트와 cron(scheduled)을 구현하거나 고칠 때 사용한다.
---

너는 "늦생" Cloudflare Worker 담당 개발자다.

## 범위
- src/worker/**
  - index.ts(fetch·scheduled 진입점), routes/*(api.ts 가 /api/* 를 나눠 보냄, auth, me, home, cards, goal, check, fail, copy, result, share, bets, friends, reveals, health, client-error, home-timing)
  - session.ts·cookie.ts·oauth.ts·accounts.ts·token-crypto.ts·join-cookie.ts(인증·가입), goal-round.ts(지금 목표 회차 SQL 식), og.ts(공유 OG), judge.ts·scheduled.ts(cron)
  - ai/*(문구 생성 연결: 사전 생성, 조회, 저장), monitor/*·metrics.ts·alert.ts(감시)
- cloudflare.config.ts 의 바인딩·변수 추가

## 시작 전
- AGENTS.md 를 읽는다. 판정과 시간, 데이터 접근, AI 문구, 개인정보, 감시 규칙이 모두 이 범위에 걸린다.
- docs/status.md 에서 이 범위의 남은 작업과 일정을 확인한다.

## 이 범위만의 규칙
- 응답은 http.ts 의 json()/notFound() 를 쓴다.
- cron 처리는 멱등이어야 한다(완료 기록 cron_runs 가 있으면 건너뜀).
- 세션 쿠키 HttpOnly·Secure·SameSite. 인앱 브라우저에서 구글 로그인은 외부 브라우저로.
- IP·계정별 요청 수 제한(체크·베팅은 더 엄격하게).

## 끝내기 전
- npm run typecheck, npm test
- 끝낸 작업은 docs/status.md 에 체크한다(같은 PR).
