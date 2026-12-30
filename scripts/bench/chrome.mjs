// 설치된 Chrome 을 화면 없이 띄워 DevTools 프로토콜로 다룬다(새 의존성 없이 접속 시간을 재려고).
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CANDIDATES = [
	process.env.CHROME_PATH,
	"C:/Program Files/Google/Chrome/Application/chrome.exe",
	"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
	"/usr/bin/google-chrome",
];

export async function openChrome() {
	const path = CANDIDATES.find((p) => p && existsSync(p));
	if (!path) throw new Error("Chrome 을 찾지 못했습니다. CHROME_PATH 로 알려 주세요.");
	const profile = mkdtempSync(join(tmpdir(), "ns-bench-"));
	const child = spawn(path, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "about:blank"]);
	const endpoint = await new Promise((resolve, reject) => {
		let log = "";
		child.stderr.on("data", (d) => {
			log += d;
			const m = /DevTools listening on (ws:\S+)/.exec(log);
			if (m) resolve(m[1]);
		});
		child.once("exit", () => reject(new Error("Chrome 이 바로 꺼졌습니다.")));
	});
	const ws = new WebSocket(endpoint);
	await new Promise((resolve, reject) => Object.assign(ws, { onopen: resolve, onerror: reject }));

	let nextId = 0;
	const waiting = new Map();
	/** 보낸 요청의 경로. 비우고 다시 쓴다. */
	const requests = [];
	ws.onmessage = ({ data }) => {
		const m = JSON.parse(data);
		if (m.method === "Network.requestWillBeSent") requests.push(new URL(m.params.request.url).pathname);
		const w = waiting.get(m.id);
		if (!w) return;
		waiting.delete(m.id);
		if (m.error) w.reject(new Error(m.error.message));
		else w.resolve(m.result);
	};
	const send = (method, params = {}, sessionId) =>
		new Promise((resolve, reject) => {
			const id = ++nextId;
			waiting.set(id, { resolve, reject });
			ws.send(JSON.stringify({ id, method, params, sessionId }));
		});

	const { targetId } = await send("Target.createTarget", { url: "about:blank" });
	const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
	const page = (method, params) => send(method, params, sessionId);
	const evaluate = async (expression) => (await page("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result.value;

	async function close() {
		const exited = new Promise((resolve) => child.once("exit", resolve));
		await send("Browser.close").catch(() => undefined);
		await exited;
		rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
	}
	return { page, evaluate, close, requests };
}
