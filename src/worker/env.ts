/**
 * Worker 환경(바인딩·변수·비밀값) 타입.
 *
 * 실제 정의는 cloudflare.config.ts 의 `env` 이고, 전역 `Env` 타입은
 * `npx cf workers types`(또는 `npm run dev`/`npm run typecheck`)가
 * .cloudflare/types/index.d.ts 에 생성한다. 설정을 바꾸면 다시 생성된다.
 */
export type AppEnv = Env;
