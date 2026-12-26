# 늦생

출시일부터 12/31까지 목표 하나를 매일 체크하는 모바일 웹앱.
하루의 경계는 한국 시간 새벽 4시. 체크하면 AI가 칭찬하고, 안 하면 다음 접속 때 AI가 돌려까기를 한다. 친구는 공유 링크로 성공/실패에 한 번 건다(돈·포인트 없음).
앱 설치·푸시 알림·결제는 없다.

- 스택: TypeScript(strict), React + Vite, Cloudflare Workers, D1(SQLite), Vitest
- 배포 구조: Worker **하나**에 정적 파일(웹앱) + API + 예약 작업(cron)
  - 정적 파일이 먼저 나가고, `/api/*`, `/auth/*`, `/s/*` 만 Worker가 먼저 받는다.
  - 어떤 정적 파일과도 맞지 않는 경로는 SPA로 `index.html`.
- Cloudflare 설정은 `cloudflare.config.ts` (cf CLI 형식). `@cloudflare/vite-plugin` 2.x는 `wrangler.jsonc`를 읽지 않는다.
- 문서 목록: [docs/README.md](docs/README.md)

## 시작하기

Node.js 22.23+ / 24.22+ / 26.12+ 가 필요하다.

```sh
# 1. 설치
npm install

# 2. Cloudflare 로그인 후 D1 생성 (운영 DB, 처음 한 번)
npx cf auth login
npx cf d1 create --name neutsaeng-db
#    → 출력된 uuid 를 cloudflare.config.ts 의 D1_DATABASE_ID 에 넣는다.

# 3. 로컬 비밀값
cp .dev.vars.example .dev.vars   # 값 채우기

# 4. 로컬 DB에 마이그레이션 적용 (로컬은 D1 생성 전에도 된다)
npm run db:migrate:local

# 5. 개발 서버 (웹앱 + Worker 함께)
npm run dev
#    http://localhost:5173  → 랜딩 화면 (API 확인: /api/health)
```

로컬에서도 실제 카카오·구글 로그인으로 들어간다. 두 콘솔의 Redirect URI 에 `http://localhost:5173/auth/kakao/callback`, `http://localhost:5173/auth/google/callback` 을 등록해 둔다. 처음부터 다시 해 보려면 내 계정에서 탈퇴하고 다시 가입한다.

로컬 cron 실행:

```sh
curl -X POST "http://localhost:5173/cdn-cgi/local/explorer/api/local/scheduled?worker=neutsaeng" \
  -H "Content-Type: application/json" -d '{"cron":"5,20,35,50 19-20 * * *"}'
```

## 배포

```sh
# 운영 비밀값 등록 (각각 한 번. --text 값은 셸 기록에 남을 수 있으니 주의)
npx cf workers secrets update OPENAI_API_KEY --worker neutsaeng --text "<값>"
# SESSION_SIGNING_KEY, KAKAO_REST_API_KEY, KAKAO_CLIENT_SECRET, KAKAO_ADMIN_KEY,
# GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, PROVIDER_TOKEN_KEY, ALERT_WEBHOOK_URL 도 같은 방식
# 감시 사용량 조회 CF_ANALYTICS_TOKEN, OPENAI_ADMIN_KEY 도 등록한다(안 쓰면 0). 만드는 법: docs/monitoring.md 6
# 베타 초대 코드 BETA_INVITE_CODE 도 등록한다(무작위 값, 초대 링크는 /auth/beta?code=<값>)

npm run db:migrate:remote
npm run deploy
```

## 명령어

| 명령 | 하는 일 |
| --- | --- |
| `npm run dev` | 웹앱 + Worker 개발 서버 (Vite + @cloudflare/vite-plugin) |
| `npm run build` | 프로덕션 빌드 → `.cloudflare/output/` |
| `npm run preview` | 빌드 결과를 Workers 런타임으로 미리보기 |
| `npm run deploy` | 빌드 후 `cf deploy --prebuilt` |
| `npm run types` | `cloudflare.config.ts` 로부터 `Env` 타입 생성 (`.cloudflare/types/`) |
| `npm run typecheck` | 타입 생성 → `tsc --noEmit` (Worker·공용) → `tsc --noEmit -p src/web` (웹앱) |
| `npm test` | `vitest run` |
| `npm run db:migrate:local` | 로컬 D1에 `migrations/` 적용 |
| `npm run db:migrate:remote` | 운영 D1에 `migrations/` 적용 |

`cf d1 migrations apply` 는 DB 이름 대신 ID만 받기 때문에, 두 마이그레이션 명령은
[scripts/d1-migrate.mjs](scripts/d1-migrate.mjs)가 `cloudflare.config.ts` 의 `D1_DATABASE_ID` 를 읽어 넘긴다.

## 폴더 구조

```
AGENTS.md                  작업 규칙 (CLAUDE.md 는 이 파일을 불러온다)
cloudflare.config.ts       Worker 설정 (이름, D1, cron, 변수·비밀값, assets 라우팅, observability)
vite.config.ts             React + Cloudflare 플러그인
index.html                 웹앱 진입 HTML
src/
  web/                     React 웹앱
    screens/               화면 (시안 design/*.dc.html 과 1:1, 가입 화면 Join·개인정보처리방침 Privacy 는 시안 없음)
    components/            공용 UI (고정 상단 바 TopBar, 가운데 모달 틀 Popup, 칭찬과 실패 카드 CopyCard, 베팅 표시 BetParts, 카드 공개 RevealCard, 돌려까기 박수 ClapRain 포함)
    me.ts home.ts goal.ts check.ts copyApi.ts shareApi.ts bet.ts friends.ts result.ts cards.ts session.ts login.ts
                           API 호출 (화면에서 fetch 를 직접 하지 않는다)
    reveal.ts sound.ts     카드를 연 판정일·소리 끄기 기기 저장, 효과음 재생 시작
    confetti.ts revealSound.ts
                           칭찬 컨페티·효과음 재생 (처음 쓸 때 받는다)
    useStopReveal.ts       화면을 벗어나면 카드 효과와 소리 정지
    homeCard.ts dayCard.ts cardImage.ts askFriends.ts
                           홈 카드 고르기, 공유할 일일 카드, 공유 카드 PNG(공유 화면에서만 받는다), 내 공유 링크 보내기
    back.ts                상단 바의 뒤로 버튼이 갈 곳
    returnPath.ts pendingPick.ts tabOnce.ts useToLogin.ts
                           로그인 뒤 보던 화면으로 돌아가기, 고른 쪽 되돌리기, 둘이 쓰는 탭 저장(10분, 한 번), 로그인 화면으로 보내기
    assets/sounds/         효과음 파일과 출처(CREDITS.md)
    mock.ts                시안 예시 데이터(짤 카드 미리보기만)
    styles/                tokens.css, global.css
  worker/
    index.ts               Worker 진입점 (fetch + scheduled), 모든 응답에 보안 헤더(http.ts SECURITY_HEADERS)
    routes/                api.ts(/api/* 분기), auth, me, home, cards, goal, check, fail, copy, result, share, bets, friends, reveals, health, client-error
    session.ts cookie.ts oauth.ts accounts.ts token-crypto.ts join-cookie.ts
    rate-limit.ts          요청 수 제한(IP·계정·체크·베팅, 기준 수치는 cloudflare.config.ts 의 RL_*)
                           카카오·구글 로그인, 세션, 가입(이름·나이 확인 전까지 가입 쿠키), 탈퇴 시 연결 해제
    goal-round.ts          지금 목표 회차 SQL 식(베팅·공유·친구·문구가 같이 쓴다)
    og.ts                  /s/:id 공유 링크 OG 메타
    scheduled.ts           cron 분기: 판정 확정, 문구 사전 생성, 감시
    judge.ts               판정 확정 SQL(어제 성공·실패, 12/31엔 시즌 결과)
    ai/                    문구 생성 연결(사전 생성, 조회 시점 생성, 저장)
    monitor/ metrics.ts alert.ts
                           감시 지표·알림 (docs/monitoring.md)
  copy/                    문구 생성 모듈 (플랫폼 코드 import 금지)
  shared/                  웹·Worker 공용 순수 함수와 타입 (day.ts 판정일, season, goal, me, home, cards, share, bet, friends, result)
public/_headers            정적 파일(화면) 응답 보안 헤더: iframe 금지, nosniff, Referrer-Policy, HSTS. 글꼴 캐시
public/fonts/              직접 제공하는 글꼴과 라이선스(OFL). 파일을 바꾸면 폴더 이름의 버전도 바꾼다
migrations/                D1 스키마 (0001~)
scripts/d1-migrate.mjs     D1 마이그레이션 래퍼
scripts/usage-report.mjs   이용 현황 보고서(D1 읽기 전용, docs/usage-analytics.md)
design/                    화면 시안(.dc.html)과 tokens.css
docs/                      status.md(진행 상황·남은 작업), monitoring.md, usage-analytics.md, README.md(문서 링크)
.github/workflows/ci.yml   push(main)·PR: npm ci → typecheck → test
.dev.vars.example          로컬 비밀값 이름 목록
.claude/agents/            개발용 에이전트 정의 (파일 하나 = 에이전트 하나)
  worker-api.md            Worker API·인증·cron
  web-ui.md                React 웹앱
  copy-writer.md           문구 생성 모듈
  db-migration.md          D1 스키마·마이그레이션
  reviewer.md              커밋 전 리뷰 (읽기 전용)
```

## 판정일 규칙

- 판정일은 한국 날짜 `YYYY-MM-DD`. KST 00:00~03:59는 전날 몫.
- 판정일 D의 마감은 D+1 04:00 KST. 매일 04:05 KST(UTC 19:05)부터 05:50까지 15분마다 cron이 직전 판정일을 확정한다(실패하면 다음 실행이 재시도, 완료된 날은 건너뜀).
- 시즌 마지막 판정일은 `2026-12-31`.
- DB의 시각은 `INTEGER`(epoch ms), 판정일은 `TEXT`.
