import type { AppEnv } from "./env.ts";
import { notFound } from "./http.ts";
import { recordRequest } from "./metrics.ts";
import { handleApi } from "./routes/api.ts";
import { handleAuth } from "./routes/auth.ts";
import { handleShare } from "./routes/share.ts";
import { handleScheduled } from "./scheduled.ts";

// 정적 파일이 먼저 나가고, /api/* /auth/* /s/* 만 이 Worker 가 먼저 받는다(cloudflare.config.ts 의 assets.runWorkerFirst).
export default {
	async fetch(request, env, _ctx) {
		const url = new URL(request.url);
		// 모든 요청의 경로·상태·소요 시간을 감시용으로 남긴다(5xx·체크 실패 알림, Worker 한도 사용량).
		const startedAt = Date.now();
		const done = (status: number) =>
			recordRequest(env, { pathname: url.pathname, method: request.method, status, ms: Date.now() - startedAt });
		try {
			const res = await route(request, env, url);
			done(res.status);
			return res;
		} catch (error) {
			// 잡히지 않은 오류는 500 으로 세고 그대로 던져 Cloudflare 로그에도 남긴다.
			done(500);
			throw error;
		}
	},

	async scheduled(controller, env, ctx) {
		ctx.waitUntil(handleScheduled(controller, env));
	},
} satisfies ExportedHandler<AppEnv>;

function route(request: Request, env: AppEnv, url: URL): Promise<Response> {
	const { pathname } = url;
	if (pathname === "/api" || pathname.startsWith("/api/")) return handleApi(request, env, url);
	if (pathname === "/auth" || pathname.startsWith("/auth/")) return handleAuth(request, env, url);
	if (pathname.startsWith("/s/")) return handleShare(request, env, url);

	// 그 밖의 경로는 정적 파일·SPA 로 처리되므로 보통 여기 오지 않는다.
	return Promise.resolve(notFound());
}
