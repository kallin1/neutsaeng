import { defineConfig } from "vitest/config";

// 순수 함수 단위 테스트(Node). Worker 런타임이 필요한 테스트가 생기면 @cloudflare/vitest-plugin 을 추가한다.
export default defineConfig({
	test: {
		include: ["src/**/*.test.ts"],
		environment: "node",
	},
});
