// Cloudflare 설정 (cf CLI + @cloudflare/vite-plugin 2.x 형식)
// @cloudflare/vite-plugin 2.x 는 wrangler.jsonc 를 읽지 않으므로 이 파일이 유일한 Worker 설정이다.
import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./src/worker/index.ts" with { type: "cf-worker" };

// 판정 확정: 매일 UTC 19:05 = 한국 04:05. 직전 판정일을 확정한다.
const JUDGE_CRON = "5 19 * * *";
// 문구 사전 생성: UTC 00:00~08:59 매분 = 한국 09:00~17:59.
const PREGEN_CRON = "* 0-8 * * *";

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
			// 매일 UTC 19:05 = 한국 시간(KST) 04:05 — 직전 판정일 확정
			triggers.scheduled({ schedule: JUDGE_CRON }),
			// UTC 00:00~08:59 매분 = 한국 09:00~17:59 — 문구 사전 생성
			triggers.scheduled({ schedule: PREGEN_CRON }),
		],

		observability: { enabled: true },

		env: {
			ASSETS: bindings.assets(),
			DB: bindings.d1({ name: "neutsaeng-db", id: D1_DATABASE_ID }),

			// 일반 변수
			APP_ORIGIN: bindings.text(
				ctx.mode === "development" ? "http://localhost:5173" : "https://neutsaeng.conoz.workers.dev",
			),
			AI_DAILY_CAP: bindings.text("3000"),
			// scheduled.ts 가 받은 cron 표현식으로 어떤 작업인지 나눈다.
			JUDGE_CRON: bindings.text(JUDGE_CRON),
			PREGEN_CRON: bindings.text(PREGEN_CRON),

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
			// cron 실패 알림을 보낼 디스코드 웹훅 URL(빌드 알림과 다른 채널). 비워 두면 알림 없이 로그만 남긴다(로컬).
			ALERT_WEBHOOK_URL: bindings.secret(),
			// 로컬 개발 표시. 로컬 .dev.vars 는 DEV_MODE=1, 운영에는 0 으로 등록한다(session.ts isLocalDev).
			// secret() 으로 선언한 값은 운영에 등록돼 있어야 배포되므로 운영에도 0 을 넣어 둔다. 운영에 1 을 넣으면 안 된다.
			DEV_MODE: bindings.secret(),
		},
	},
}));
