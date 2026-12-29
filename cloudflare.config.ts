// Cloudflare 설정 (cf CLI + @cloudflare/vite-plugin 2.x 형식)
// @cloudflare/vite-plugin 2.x 는 wrangler.jsonc 를 읽지 않으므로 이 파일이 유일한 Worker 설정이다.
import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./src/worker/index.ts" with { type: "cf-worker" };

// 판정 확정: 매일 UTC 19:05~20:50 15분마다 = 한국 04:05~05:50, 하루 8번. 직전 판정일을 확정한다.
// 첫 실행이 실패해도(D1 장애 등) 뒤 실행이 다시 확정한다. 완료 기록(cron_runs)이 있으면 뒤 실행은 건너뛴다.
const JUDGE_CRON = "5,20,35,50 19-20 * * *";
// 문구 사전 생성: UTC 00:00~08:57 3분마다 = 한국 09:00~17:57, 하루 180번. 한 번에 20명이라 3,600명까지 만들어 AI_DAILY_CAP(3000)보다 많다.
// 더 자주 돌리면 할 일이 없는 실행이 D1 읽기 한도를 쓴다(docs/perf/pregen-cron.md).
const PREGEN_CRON = "*/3 0-8 * * *";
// 감시: 10분마다 지표를 보고 디스코드로 알린다. UTC 00:10 실행(한국 09:10)은 하루 요약도 보낸다.
// 무료 플랜 cron 은 계정당 5개다(판정·사전 생성·감시로 3개 사용).
const MONITOR_CRON = "*/10 * * * *";

// 요청 수 제한 기준. RL_* 바인딩과 메모리 카운터(src/worker/rate-limit.ts)가 같은 값을 쓴다.
// period 는 Cloudflare 바인딩 제약으로 10 또는 60(초)만 된다.
const RATE_LIMITS = {
	// /api, /auth, /s. 통신사 NAT 로 여러 사람이 한 IP 를 쓰므로 넉넉하게
	ip: { limit: 300, period: 60 },
	// 로그인한 사람의 /api
	user: { limit: 120, period: 60 },
	// 체크, 베팅(계정당)
	strict: { limit: 10, period: 60 },
} as const;

/**
 * D1 데이터베이스 ID (자리표시자).
 * 생성 방법:
 *   npx cf auth login
 *   npx cf d1 create --name neutsaeng-db
 * 출력된 "uuid" 값으로 아래 문자열을 바꾼다.
 * scripts/d1-migrate.mjs 도 이 값을 읽어 마이그레이션을 적용한다.
 */
export const D1_DATABASE_ID = "000ac59e-44d8-4a5d-8c6f-cafc1a281424";

export default defineConfig((ctx) => ({
	worker: {
		name: "neutsaeng",
		compatibilityDate: "2026-12-10",
		entrypoint,

		// 정적 파일(웹앱)이 먼저 나가고, 아래 경로만 Worker 가 먼저 받는다.
		// 어떤 정적 파일과도 맞지 않는 경로는 SPA 로 index.html.
		assets: {
			notFoundHandling: "single-page-application",
			runWorkerFirst: ["/api/*", "/auth/*", "/s/*"],
		},

		triggers: [
			// 매일 UTC 19:05~20:50 15분마다 = 한국 시간(KST) 04:05~05:50 — 직전 판정일 확정(실패하면 다음 실행이 재시도)
			triggers.scheduled({ schedule: JUDGE_CRON }),
			// UTC 00:00~08:57 3분마다 = 한국 09:00~17:57 — 문구 사전 생성
			triggers.scheduled({ schedule: PREGEN_CRON }),
			// 10분마다 — 감시 지표 확인·알림, 한국 09:10 에는 하루 요약
			triggers.scheduled({ schedule: MONITOR_CRON }),
		],

		observability: { enabled: true },

		env: {
			ASSETS: bindings.assets(),
			DB: bindings.d1({ name: "neutsaeng-db", id: D1_DATABASE_ID }),
			// 감시용 이벤트(요청·AI 호출·프론트 오류·공유)를 쓰는 곳. 처음 쓸 때 데이터셋이 자동으로 생긴다(src/worker/metrics.ts).
			EVENTS: bindings.analyticsEngineDataset({ name: "neutsaeng_events" }),
			// 위 데이터셋을 Worker 안에서 SQL 로 읽는다(감시 cron). API 토큰이 필요 없다.
			ANALYTICS: bindings.analyticsSql(),
			// 지금 배포된 버전 ID·배포 시각. 이벤트와 알림에 붙여 "배포 직후인지"를 바로 본다.
			CF_VERSION_METADATA: bindings.versionMetadata(),
			// 요청 수 제한(src/worker/rate-limit.ts). 데이터센터별 근사치라 메모리 카운터와 같이 쓴다. namespace 는 Cloudflare 계정 안에서 겹치지 않는 정수.
			RL_IP: bindings.rateLimit({ namespace: "2612301", simple: RATE_LIMITS.ip }),
			RL_USER: bindings.rateLimit({ namespace: "2612302", simple: RATE_LIMITS.user }),
			RL_STRICT: bindings.rateLimit({ namespace: "2612303", simple: RATE_LIMITS.strict }),
			// Worker 가 이 파일을 import 하면 개발 서버가 막으므로 메모리 카운터에는 값으로 넘긴다.
			RATE_LIMITS: bindings.json(RATE_LIMITS),

			// 일반 변수
			APP_ORIGIN: bindings.text(
				ctx.mode === "development" ? "http://localhost:5173" : "https://neutsaeng.conoz.workers.dev",
			),
			AI_DAILY_CAP: bindings.text("3000"),
			// 감시가 D1 사용량(알림 8)을 Cloudflare API 로 조회할 때 쓴다. 비밀값 아님. 토큰은 CF_ANALYTICS_TOKEN.
			CF_ACCOUNT_ID: bindings.text("ad536214475f58f9ffee13a674ae5007"),
			D1_DATABASE_NAME: bindings.text("neutsaeng-db"),
			// 알림 9 에서 이 OpenAI 프로젝트 비용만 더한다(proj_...). 비우면 조직 전체 비용.
			OPENAI_PROJECT_ID: bindings.text(""),
			// scheduled.ts 가 받은 cron 표현식으로 어떤 작업인지 나눈다.
			JUDGE_CRON: bindings.text(JUDGE_CRON),
			PREGEN_CRON: bindings.text(PREGEN_CRON),
			MONITOR_CRON: bindings.text(MONITOR_CRON),

			// 비밀값 — 값은 코드에 넣지 않는다.
			// 로컬: .dev.vars / 운영: npx cf workers secrets update <NAME> --worker neutsaeng
			OPENAI_API_KEY: bindings.secret(),
			SESSION_SIGNING_KEY: bindings.secret(),
			KAKAO_REST_API_KEY: bindings.secret(),
			KAKAO_CLIENT_SECRET: bindings.secret(),
			KAKAO_ADMIN_KEY: bindings.secret(),
			GOOGLE_CLIENT_ID: bindings.secret(),
			GOOGLE_CLIENT_SECRET: bindings.secret(),
			PROVIDER_TOKEN_KEY: bindings.secret(),
			// cron 실패·감시 알림·하루 요약을 보낼 디스코드 웹훅 URL(빌드 알림과 다른 채널). 비워 두면 알림 없이 로그만 남긴다(로컬).
			ALERT_WEBHOOK_URL: bindings.secret(),
			// 감시용 사용량 조회 키. 둘 다 운영에 등록해야 배포되므로, 안 쓸 때는 0 을 넣는다(0 이면 그 조회는 꺼짐).
			// Cloudflare API 토큰, 권한은 Account > D1 > Read(D1 사용량 /d1/insights, 알림 8). Account Analytics Read 만으로는 401.
			CF_ANALYTICS_TOKEN: bindings.secret(),
			// OpenAI Admin 키(비용 조회, 알림 9). 권한을 좁힐 수 없는 조직 관리자 키라 만료일을 짧게 잡아 만든다.
			OPENAI_ADMIN_KEY: bindings.secret(),
			// 베타 초대 코드. 정식 출시(12/26 04:00) 전에는 /auth/beta?code=<값> 링크를 연 사람만 가입한다(src/worker/beta.ts).
			// 추측하기 어려운 무작위 값으로 등록한다. 0 이면 초대를 받지 않는다. 출시 뒤에는 쓰지 않지만 선언돼 있는 동안은 등록돼 있어야 배포된다.
			BETA_INVITE_CODE: bindings.secret(),
		},
	},
}));
