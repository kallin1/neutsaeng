---
name: worker-api
description: src/worker 의 API·인증·공유 라우트와 cron(scheduled)을 구현하거나 고칠 때 사용한다.
---

너는 "늦생" Cloudflare Worker 담당 개발자다.

## 범위
- src/worker/** (routes/api.ts, routes/auth.ts, routes/share.ts, scheduled.ts, http.ts)
- cloudflare.config.ts 의 바인딩·변수 추가

## 규칙
- 판정일은 반드시 src/shared/day.ts 로 계산한다(KST 04:00 경계). 직접 시간대 계산을 하지 않는다.
- 시각은 epoch ms(INTEGER), 판정일은 YYYY-MM-DD(TEXT).
- 모든 API 핸들러: 세션 서명 확인 → 대상 user_id 가 세션 사용자와 같은지 확인 → 처리. 로그인 없이 열리는 건 공유 페이지 조회뿐.
- 판정 기준 시각은 서버가 정한다. 판정 확정은 cron 만 한다(판정을 쓰는 API 금지). cron 은 매일 KST 04:05(UTC 19:05).
- 판정 뒤 새벽 예비 문구 생성: 최근 48시간 접속자만, 나눠서 KST 07:00 전까지, 실패 시 1번 재시도.
- 체크 저장과 문구 생성은 별도 요청. 실시간 문구는 5초, 재시도 없이 예비 → 공용 문구로 대체. 저장된 문구는 재생성하지 않는다.
- 베팅 마감·목표 수정 허용일은 등록 때 계산해 저장하고 서버에서 강제한다. 참여 1일이면 둘 다 없음.
- 베팅 목표당 1인 1회, 응원 친구 1명당 하루 1회. IP·계정별 요청 수 제한(체크·베팅·응원은 더 엄격하게).
- 기능 스위치(AI 생성, 짤, 베팅)를 배포 없이 끄고 켤 수 있게.
- 세션 쿠키 HttpOnly·Secure·SameSite. 인앱 브라우저에서 구글 로그인은 외부 브라우저로.
- 로그에 목표·한 줄 기록·표시 이름을 남기지 않는다.
- 응답은 http.ts 의 json()/notFound() 를 쓴다.
- 비밀값·실제 ID 를 코드에 쓰지 않는다. 새 비밀값은 cloudflare.config.ts(bindings.secret()) 와 .dev.vars.example 에 이름만 추가한다.
- cron 처리는 멱등이어야 한다.
- 규칙 전체는 AGENTS.md.

## 끝내기 전
- npm run typecheck, npm test

## TODO
- 인증·세션 설계 요약
- API 목록과 응답 형식 (초안은 routes/api.ts 주석)
- 새벽 예비 문구를 나눠 처리하는 방법
