import type { AppEnv } from "./env.ts";

/** 로컬 개발에서 로그인 없이 쓰는 고정 사용자 */
export const DEV_USER_ID = "dev-local";

/**
 * 로컬 개발인지. 참이면 로그인 없이 개발용 사용자로 대신하고 /api/dev/* 가 열린다.
 * APP_ORIGIN 은 빌드 모드로 정해져 개발 모드로 잘못 배포하면 운영에서도 참이 되므로,
 * DEV_MODE=1 까지 있어야 한다(로컬 .dev.vars 는 1, 운영 비밀값은 0 으로 등록한다).
 */
export function isLocalDev(env: AppEnv): boolean {
	return env.DEV_MODE === "1" && env.APP_ORIGIN.startsWith("http://localhost");
}

/**
 * 요청한 사람의 user_id. 로그인 안 했으면 null(API 는 401).
 * TODO: 로그인이 병합되면 세션 쿠키 서명을 확인해 user_id 를 꺼내도록 채운다.
 *       로컬에서 세션이 없을 때만 개발용 사용자로 대신한다(운영에서는 절대 대신하지 않는다).
 */
export async function getSessionUserId(_request: Request, env: AppEnv): Promise<string | null> {
	if (isLocalDev(env)) return DEV_USER_ID;
	return null;
}
