// 첫 진입 벤치마크(과제 1). 운영이 아니라 로컬에서 돌린다.
//   node scripts/bench/entry.mjs --target <비교할 작업 폴더> [--rounds 25] [--rtt 150] [--json]
// 1) Chrome 으로 주소를 열어 화면이 보일 때까지의 시간과 요청 수를 잰다(왕복 지연을 넣음).
// 2) 같은 진입 순서를 여러 명이 동시에 밟게 해 처리량과 지연을 잰다(지연 없음, Worker 만).
import { resolve } from "node:path";
import { openChrome } from "./chrome.mjs";
import { buildApp, percentiles, seedSessions, startApp } from "./local-app.mjs";

const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const dir = resolve(option("--target", "."));
const rounds = Number(option("--rounds", 25));
const rtt = Number(option("--rtt", 150));
const port = Number(option("--port", 4810));
const FLOWS = 400;
const CONCURRENCY = 50;
const origin = `http://localhost:${port}`;

// 화면에 보이는 글로 판단해 앱 코드와 무관하게 잰다.
const SCENARIOS = {
	"재방문, 세션 만료": { path: "/home", visible: "벤치 목표", cookies: (s) => [["ns_rt", s.refresh, "/auth"]] },
	"재방문, 세션 유효": { path: "/home", visible: "벤치 목표", cookies: (s) => [["ns_rt", s.refresh, "/auth"], ["ns_at", s.access, "/"]] },
	"비로그인 첫 화면": { path: "/", visible: "다 놀았니?", cookies: () => [] },
};

async function measureEntry(sessions) {
	const chrome = await openChrome();
	try {
		await chrome.page("Page.enable");
		await chrome.page("Network.enable");
		await chrome.page("Network.emulateNetworkConditions", { offline: false, latency: rtt, downloadThroughput: 1_250_000, uploadThroughput: 625_000 });
		const visit = async ({ path, visible, cookies }) => {
			await chrome.page("Network.clearBrowserCookies");
			for (const [name, value, cookiePath] of cookies(sessions.pop())) {
				await chrome.page("Network.setCookie", { name, value, url: origin, path: cookiePath, httpOnly: true });
			}
			chrome.requests.length = 0;
			await chrome.page("Page.navigate", { url: origin + path });
			const ms = await chrome.evaluate(`new Promise((done, fail) => {
				const start = Date.now();
				const look = () => {
					if (document.body?.innerText.includes(${JSON.stringify(visible)})) {
						return done(performance.now());
					}
					if (Date.now() - start > 15000) return done(null);
					requestAnimationFrame(look);
				};
				look();
			})`);
			return ms && { ms, requests: chrome.requests.filter((p) => /^\/(api|auth)\//.test(p) && p !== "/api/home-timing") };
		};
		const results = Object.fromEntries(Object.keys(SCENARIOS).map((k) => [k, []]));
		await visit(SCENARIOS["재방문, 세션 유효"]); // 정적 파일을 받아 둔 재방문 상태로 만든다
		for (let i = 0; i < rounds; i++) {
			for (const [name, scenario] of Object.entries(SCENARIOS)) {
				const r = await visit(scenario);
				if (!r) throw new Error(`${name}: 화면이 보이지 않았습니다.`);
				results[name].push(r);
			}
		}
		return Object.entries(results).map(([name, rs]) => ({
			name,
			...percentiles(rs.map((r) => r.ms)),
			requests: rs.at(-1).requests.join(" → "),
		}));
	} finally {
		await chrome.close();
	}
}

/** 만료된 세션으로 홈에 들어오는 순서를 화면과 똑같이 밟는다. */
async function measureLoad(sessions, single) {
	const times = [];
	let failed = 0;
	let requests = 0;
	const call = async (path, method, cookie) => {
		requests += 1;
		const res = await fetch(origin + path, {
			method,
			headers: { cookie, origin, "content-type": "application/json" },
			...(method === "POST" ? { body: JSON.stringify({ home: true }) } : {}),
		});
		const body = await res.json();
		return { status: res.status, body, cookie: res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") };
	};
	const flow = async (s) => {
		if (single) {
			const r = await call("/auth/entry", "POST", `ns_rt=${s.refresh}`);
			return r.status === 200 && r.body.home?.goal?.text === "벤치 목표";
		}
		if ((await call("/api/me", "GET", "")).status !== 401) return false;
		const { cookie } = await call("/auth/refresh", "POST", `ns_rt=${s.refresh}`);
		if ((await call("/api/me", "GET", cookie)).status !== 200) return false;
		return (await call("/api/home", "GET", cookie)).body.goal?.text === "벤치 목표";
	};
	const started = performance.now();
	await Promise.all(
		Array.from({ length: CONCURRENCY }, async () => {
			for (let s = sessions.pop(); s; s = sessions.pop()) {
				const at = performance.now();
				if (!(await flow(s))) failed += 1;
				times.push(performance.now() - at);
			}
		}),
	);
	const seconds = (performance.now() - started) / 1000;
	return { concurrency: CONCURRENCY, ...percentiles(times), failed, requests, entriesPerSecond: Math.round(times.length / seconds) };
}

buildApp(dir, origin);
const sessions = seedSessions(dir, FLOWS + rounds * 3 + 1 + 100);
const stop = await startApp(dir, port);
try {
	const entry = await measureEntry(sessions.splice(0, rounds * 3 + 1));
	const single = (await fetch(`${origin}/auth/entry`, { method: "POST", headers: { origin } })).status !== 404;
	await measureLoad(sessions.splice(0, 100), single); // 예열
	const load = await measureLoad(sessions, single);
	const report = { dir, rtt, entry, load };
	if (args.includes("--json")) console.log(JSON.stringify(report, null, 2));
	else {
		console.log(`\n■ 화면이 보일 때까지 (ms, 왕복 지연 ${rtt}ms)`);
		console.table(entry);
		console.log("\n■ 부하: 세션이 만료된 사람이 동시에 들어올 때 (ms)");
		console.table([load]);
	}
} finally {
	stop();
}
