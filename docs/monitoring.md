# 모니터링

운영 설계 문서(늦생 운영 설계) 6~10절을 코드와 외부 서비스에 연결한 내용이다. **기준 수치는 아직 임시값**이고 모두 [`src/worker/monitor/config.ts`](../src/worker/monitor/config.ts) 한 파일에 있다. 수치를 바꿀 때는 그 파일만 고친다.

## 구성

```
사용자 → Worker ─┬→ Analytics Engine(neutsaeng_events): 요청 / AI 호출 / 프론트 오류 / 공유 열람
                 ├→ D1: cron_runs(판정 완료), monitor_alerts(알림 상태), 기존 ai_usage·pregen_metrics·judgments
                 └→ Workers Logs (최대 7일)

UptimeRobot (5분) → /api/health, /api/health/cron → 이메일·앱
감시 cron (10분) → ANALYTICS(SQL)로 이벤트 조회 + D1 → 디스코드(ALERT_WEBHOOK_URL)
                 ├ 매시 첫 실행: Cloudflare D1 사용량 API + OpenAI 비용 API (키가 있을 때만)
                 └ 한국 09:10 실행에서 하루 요약(재예측, 어제 D1 사용량, 이번 달 OpenAI 실제 비용 포함)
OpenAI → 예산 알림 메일(보조)
```

| 알림 | 조건 (임시값) | 어디서 | 코드 |
| --- | --- | --- | --- |
| 1 서비스 다운 | `/api/health` 실패 (Worker 또는 D1) | UptimeRobot | `routes/health.ts` |
| 2 판정 안 됨 | `/api/health/cron` 실패: 04:30 이후 직전 판정일 완료 기록 없음(판정 cron 은 05:50 까지 15분마다 재시도하므로 뒤 실행이 성공하면 회복) | UptimeRobot | `routes/health.ts`, `scheduled.ts` |
| 3 체크 저장 실패 | `/api/check` 5xx 30분 3건 이상 | 감시 cron | `monitor/evaluate.ts` |
| 4 5xx | 30분 · 50건 이상 · 1% 초과 (경로별 표시) | 감시 cron | 〃 |
| 5 AI 실패 | 30분 · 20회 이상 · 타임아웃+오류 5% 초과 | 감시 cron | 〃 |
| 6 AI 상한 | 오늘 호출 ≥ `AI_DAILY_CAP` × 80% | 감시 cron (D1) | 〃 |
| 7 Worker 한도 | 18시까지 20% 이상, 또는 언제든 80% 이상 | 감시 cron | 〃 |
| 8 D1 한도 | 읽기·쓰기 행 중 높은 쪽이 18시까지 20% 이상, 또는 언제든 80% 이상 | 감시 cron (매시, `CF_ANALYTICS_TOKEN` 있을 때) | `monitor/usage.ts`, `evaluate.ts` |
| 9 OpenAI 예산 | 이번 달 실제 비용 ≥ 예산($50)의 80% | 감시 cron (매시, `OPENAI_ADMIN_KEY` 있을 때) + OpenAI 메일 | 〃 |
| 10 프론트 오류 | 30분 50건 이상 | 감시 cron | 〃 |
| — 감시 조회 실패 | Analytics 조회가 실패하면 3·4·5·7·10 을 판단할 수 없음을 알림 | 감시 cron | 〃 |
| — 사용량 조회 실패 | 키가 있는데 D1·OpenAI 조회가 실패하면 8·9 를 판단할 수 없음을 알림(토큰 만료·권한 변경). 실패 응답의 헤더는 로그 `monitor.usage_http_error` 에 남는다. OpenAI 429 는 3·10초 뒤 다시 부르고(Retry-After 가 있으면 그 값, 최대 20초), 끝까지 429 면 알리지 않고 로그 `monitor.usage_rate_limited` 만 남긴다(아래 6). 계속 막히면 하루 요약에 "OpenAI 실제 비용 조회 실패"로 찍힌다 | 감시 cron (매시) | 〃 |
| — 판정 수 불일치 | 판정 수 < 참여자 수면 판정 cron 을 실패로 처리 → 기존 cron 실패 알림 + 알림 2 | 판정 cron | `scheduled.ts` |

- 같은 알림은 울리는 동안 30분에 한 번 다시 보내고(Worker·D1 한도와 OpenAI 예산은 6시간, AI 상한은 3시간), 회복되면 한 번 보낸다. 알림에는 할 일(설계 문서 10절)과 마지막 배포 시각이 붙는다.
- 하루 요약이 09:10에 안 오면 감시 자체가 멈춘 것이다. 직접 확인한다(설계 문서 6.1).
- 이벤트에는 사용자 ID·목표·한 줄 기록·이름을 넣지 않는다. 경로는 ID를 지운 이름(`/s/:id`)만, 프론트 오류는 메시지 없이 오류 이름·파일 위치만 남긴다.

## 출시 전 설정 (한 번)

### 1. 배포

```sh
npm run db:migrate:remote   # 0008_monitoring.sql (cron_runs, monitor_alerts)
npm run deploy
```

- 감시 알림·하루 요약은 cron 실패 알림과 같은 `ALERT_WEBHOOK_URL`로 간다. 등록돼 있는지 확인한다.
- 사용량 조회 비밀값 `CF_ANALYTICS_TOKEN`, `OPENAI_ADMIN_KEY` 는 **배포 전에 둘 다 등록**해야 한다(선언된 secret 은 등록돼 있어야 배포된다). 안 쓰면 `0` 을 넣는다. 만드는 방법은 아래 6.
- Analytics Engine 데이터셋은 첫 이벤트를 쓸 때 자동으로 생긴다.
- cron 이 3개가 된다(판정, 사전 생성, 감시). 무료 플랜은 계정당 5개다.

### 2. 배포 뒤 확인 (10~20분)

1. `https://<도메인>/api/health` → `{"ok":true,...}`, `/api/health/cron` → `"status":"waiting_first_run"` (첫 판정 전) 또는 `"ok"`.
2. 사이트를 몇 번 열어 이벤트를 만든다.
3. 다음 감시 실행(10분 단위)까지 기다린다. **"감시 지표 조회 실패" 알림이 오지 않으면** Analytics SQL 조회가 운영에서 되는 것이다.
   - 오면: Workers Logs 에서 `monitor.query_failed` 의 오류를 본다. 로컬에서는 ANALYTICS 바인딩이 동작하지 않으므로(`needs to be run remotely`) 운영에서만 확인할 수 있다.
4. 다음 날 09:10 에 하루 요약이 오는지 본다.

### 3. UptimeRobot (무료, 모니터 2개)

| 모니터 | URL | 종류 | 간격 |
| --- | --- | --- | --- |
| 늦생 서비스 | `https://<도메인>/api/health` | HTTP(s) | 5분 |
| 늦생 판정 | `https://<도메인>/api/health/cron` | HTTP(s) | 5분 |

- 둘 다 200 이 아니면(503) 다운으로 본다. 기본 설정이 그렇게 동작한다.
- 알림 받을 곳: 이메일 + UptimeRobot 앱 푸시(새벽 대응). 무료에서 디스코드·웹훅 연동이 되는지는 확인하지 못했다.
- 설계 문서의 "2회 연속 실패"는 무료에서 설정할 수 있는지 확인하지 못했다. 대신 UptimeRobot 은 알리기 전에 몇 초 안에 최대 3번 다시 확인한다. 오탐이 잦으면 유료 기능("x분 지속 시 알림")을 검토한다.

### 4. OpenAI

- 프로젝트 예산 $50, 80% 알림 메일 켜기.
- 예산이 호출을 실제로 막는지 확인한다. 막지 않으면 `AI_DAILY_CAP` 이 유일한 차단 장치다.
- 비용 단가는 `config.ts` 의 `AI_PRICE_PER_MTOK` 에 있다. OpenAI 가격이 바뀌면 고친다. 하루 요약의 AI 비용과 OpenAI 대시보드 금액을 첫날 비교한다.

### 5. Cloudflare 에서 알아 둘 것

| 항목 | 값 | 영향 |
| --- | --- | --- |
| Workers Logs 보관 | 최대 7일 (플랜 무관) | 로그 30일 보관은 불가. 숫자는 Analytics Engine(3개월)과 하루 요약으로 남긴다. 사건 로그는 7일 안에 사건 기록에 옮긴다. |
| 무료 요청 한도 | 하루 10만, UTC 0시(한국 09시) 초기화 | 넘으면 `/api/*`·`/auth/*`·`/s/*` 는 실패(429/1027), 정적 화면은 열린다. |
| cron 실행이 요청 한도에 드는지 | 문서에 없음 | 안전하게 하루 685회로 더해 계산한다(`WORKER_QUOTA.CRON_INVOCATIONS_PER_DAY`). |
| D1 Time Travel | 무료 7일, 유료 30일 | 시즌(약 11일)보다 짧다. 아래 백업을 따로 한다. |
| Analytics Engine | 무료 쓰기 하루 10만, 읽기 하루 1만 | 요청 1건 = 쓰기 1건이라 Worker 한도와 같이 찬다(Paid 전환으로 같이 해결). 감시 읽기는 하루 약 400회. |

### 6. 사용량 조회 키 (알림 8·9 자동화)

| 비밀값 | 만드는 곳 | 권한 |
| --- | --- | --- |
| `CF_ANALYTICS_TOKEN` | Cloudflare 대시보드 → 내 프로필 → API 토큰 → 사용자 지정 토큰 | Account → **D1 → Read** (`/d1/insights/databases`). Account Analytics Read 만으로는 401 (12/23 확인). 토큰을 편집해 권한만 바꾸면 값은 그대로라 다시 등록하지 않아도 된다 |
| `OPENAI_ADMIN_KEY` | OpenAI 대시보드 → Organization → Admin keys | 권한을 좁힐 수 없다(조직 관리자 키, 다른 Admin 키도 만들 수 있음). **만료일을 시즌 직후(1월 초)로** 잡는다 |

```sh
npx cf workers secrets update CF_ANALYTICS_TOKEN --worker neutsaeng
npx cf workers secrets update OPENAI_ADMIN_KEY --worker neutsaeng   # 안 쓰면 값으로 0
```

- 계정 ID(`CF_ACCOUNT_ID`)·DB 이름(`D1_DATABASE_NAME`)은 `cloudflare.config.ts` 에 일반 변수로 있다.
- `OPENAI_PROJECT_ID`(`proj_...`)를 `cloudflare.config.ts` 에 넣으면 그 프로젝트 비용만 센다. 비우면 조직 전체 비용이라 다른 프로젝트 비용도 섞인다.
- 등록 뒤 다음 정시 감시 실행(분 0~9)에서 "사용량 조회 실패" 알림이 오지 않으면 된다. 오면 알림 본문의 상태 코드(401/403 = 키·권한)를 본다.
- OpenAI 비용 API 는 운영 Worker 에서 429("You've exceeded the 10 request(s) every 1 minute(s)")가 자주 난다. 12/23 임시 Worker 실험에서 로컬에서는 200 인 같은 키가 몇 초 사이·데이터센터(NRT·HKG)마다 429·200 을 오갔다. 응답에 `x-request-id` 가 있어 OpenAI API 가 직접 막은 것이고, 우리 호출은 시간당 1번이라 Worker 가 나눠 쓰는 나가는 IP 단위로 세는 것으로 본다(무료 플랜은 고정 IP 없음). 그래서 429 는 다시 부르고, 끝까지 막히면 알리지 않는다. 12/23 부터 운영 `OPENAI_ADMIN_KEY` 는 `0`(꺼짐) — 다시 켜려면 이 수정이 배포된 뒤 키를 넣는다.
- OpenAI 비용 데이터가 얼마나 늦게 반영되는지는 문서에 없다. OpenAI 메일 알림도 계속 켜 둔다.

## 수동 확인 (키가 없을 때만, 매일 18시, 알림 8)

`CF_ANALYTICS_TOKEN` 이 없으면(`0`) 알림 8 은 자동으로 판단하지 않는다. 그때는 Cloudflare 대시보드 → D1 → `neutsaeng-db` → Metrics 에서 오늘 읽기·쓰기 행 수를 본다(`npx cf d1 insights databases --since <오늘 UTC 0시>` 로도 볼 수 있다). 한도(읽기 500만, 쓰기 10만)의 20% 이상이면 Paid 전환을 검토한다. 하루 요약에도 "자동 조회 꺼짐"으로 이 확인이 다시 적힌다.

## 백업 (1/1, 설계 문서 10절)

이 CLI(`cf`)에는 `d1 export` 가 없다. 그래서 두 가지를 한다.

```sh
# 1) 그 시점의 Time Travel 북마크를 기록해 둔다(7일 안에 그 시점으로 되돌릴 수 있다)
npx cf d1 time-travel get-bookmark <D1_DATABASE_ID>

# 2) 다시 만들 수 없는 표를 JSON 으로 받아 둔다(처음 한 번은 출시 전에 시험할 것)
npx cf d1 query <D1_DATABASE_ID> --sql "SELECT * FROM checks"
npx cf d1 query <D1_DATABASE_ID> --sql "SELECT * FROM judgments"
npx cf d1 query <D1_DATABASE_ID> --sql "SELECT * FROM results"
```

- 받은 파일에는 개인정보(한 줄 기록 등)가 들어 있다. 저장소에 올리지 않고, 시즌이 끝나면 지운다.
- 표가 크면 응답이 잘릴 수 있다. 시험할 때 행 수(`SELECT COUNT(*)`)와 받은 행 수를 맞춰 본다.

## 수치를 정할 때

1. `src/worker/monitor/config.ts` 의 ⚠️ 값을 고친다.
2. `npm run typecheck && npm test` — 경계값 테스트(`monitor/evaluate.test.ts`)가 실패하면 테스트의 기대값도 새 기준으로 고친다.
3. 설계 문서 수정 이력에 무엇을 왜 바꿨는지 남긴다.

## 아직 남은 것

- **공유 증폭(K)**: 지금은 공유 페이지 열람(`/s/:id`)만 센다. 공유 API 가 생기면 링크 생성은 그 핸들러에서 `recordShare(env, "link_created")`, 공유로 들어온 가입은 `recordShare(env, "signup")` 을 부른다. 열람 수에는 메신저 미리보기 봇 요청도 섞인다.
- **새 API 경로**: `src/worker/metrics.ts` 의 `KNOWN_ROUTES` 에 추가해야 경로별로 보인다(아니면 `/api/other` 로 묶인다).
