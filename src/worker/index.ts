import type { AppEnv } from "./env.ts";
import { notFound } from "./http.ts";
import { handleApi } from "./routes/api.ts";
import { handleAuth } from "./routes/auth.ts";
import { handleShare } from "./routes/share.ts";
import { handleScheduled } from "./scheduled.ts";

// 정적 파일이 먼저 나가고, /api/* /auth/* /s/* 만 이 Worker 가 먼저 받는다(cloudflare.config.ts 의 assets.runWorkerFirst).
export default {
	async fetch(request, env, _ctx) {
		const url = new URL(request.url);
		const { pathname } = url;

		if (pathname === "/api" || pathname.startsWith("/api/")) return handleApi(request, env, url);
		if (pathname === "/auth" || pathname.startsWith("/auth/")) return handleAuth(request, env, url);
		if (pathname.startsWith("/s/")) return handleShare(request, env, url);

		// 그 밖의 경로는 정적 파일·SPA 로 처리되므로 보통 여기 오지 않는다.
		return notFound();
	},

	async scheduled(controller, env, ctx) {
		ctx.waitUntil(handleScheduled(controller, env));
	},
} satisfies ExportedHandler<AppEnv>;
