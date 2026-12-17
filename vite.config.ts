import { cloudflare } from "@cloudflare/vite-plugin";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// cloudflare() 가 cloudflare.config.ts 를 읽어 Worker(API·cron)와 웹앱을 한 번에 띄운다.
export default defineConfig({
	plugins: [react(), cloudflare()],
	server: { port: 5173 },
});
