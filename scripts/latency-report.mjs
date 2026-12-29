// 응답 시간 보고서(운영 Analytics Engine, 읽기 전용). 배포 버전별로 나눠 개선 전후를 비교한다.
//   node scripts/latency-report.mjs [--since 2026-12-26T08:00:00Z] [--by-version] [--json]
// Analytics SQL 에 백분위 함수가 없어 이벤트를 받아 여기서 계산한다.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const has = (name) => args.includes(name);
const since = args[args.indexOf("--since") + 1 || args.length] ?? "2026-12-26T08:00:00Z";
if (Number.isNaN(Date.parse(since))) fail("--since 는 2026-12-26T08:00:00Z 같은 시각이어야 합니다.");

/** 한 번에 받는 최대 행 수. 넘으면 일부만 센 결과라 알린다. */
const MAX_ROWS = 10_000;
const config = readFileSync(new URL("../cloudflare.config.ts", import.meta.url), "utf8");
const account = /CF_ACCOUNT_ID: bindings\.text\("([0-9a-f]{32})"\)/.exec(config)?.[1];
if (!account) fail("cloudflare.config.ts 에서 CF_ACCOUNT_ID 를 찾지 못했습니다.");

function query(columns, type, extra = "") {
	const sql = `SELECT ${columns}, blob4 AS version FROM events.analyticsEngine.neutsaeng_events
		WHERE index1 = '${type}' AND timestamp >= '${new Date(since).toISOString()}' ${extra} ORDER BY timestamp DESC LIMIT ${MAX_ROWS}`;
	const cf = fileURLToPath(new URL("../node_modules/cf/bin/cf", import.meta.url));
	const r = spawnSync(process.execPath, [cf, "sql", "query", sql, "--scope-account", account], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
	if (r.status !== 0) fail(r.stderr || r.stdout);
	const { data } = JSON.parse(r.stdout.slice(r.stdout.indexOf("{")));
	if (data.length === MAX_ROWS) console.error(`최근 ${MAX_ROWS}건만 셌습니다. --since 를 늦추세요.`);
	return data;
}

function summarize(rows, keyOf, extraOf = () => ({})) {
	const groups = new Map();
	for (const r of rows) {
		const key = has("--by-version") ? `${keyOf(r)} @${String(r.version).slice(0, 8)}` : keyOf(r);
		groups.set(key, [...(groups.get(key) ?? []), r]);
	}
	return [...groups]
		.map(([구분, rs]) => {
			const ms = rs.map((r) => Number(r.ms)).sort((a, b) => a - b);
			const p = (q) => ms[Math.max(0, Math.ceil(q * ms.length) - 1)];
			return { 구분, 건수: ms.length, p50: p(0.5), p75: p(0.75), p95: p(0.95), ...extraOf(rs) };
		})
		.sort((a, b) => b.건수 - a.건수);
}

const home = summarize(
	query("blob2 AS session, double1 AS ms, double2 AS requests", "perf"),
	(r) => `홈 표시(${r.session})`,
	(rs) => ({ 평균요청수: Math.round((rs.reduce((s, r) => s + Number(r.requests), 0) / rs.length) * 10) / 10 }),
);
const api = summarize(
	query("blob1 AS route, double1 AS ms", "req", "AND blob3 IN ('2xx', '3xx') AND blob1 NOT IN ('/api/health', '/api/health/cron')"),
	(r) => r.route,
);

if (has("--json")) console.log(JSON.stringify({ since, home, api }, null, 2));
else {
	console.log(`\n■ 접속부터 홈이 보일 때까지 (ms, ${since} 이후)`);
	console.table(home);
	console.log("\n■ API 서버 처리 시간 (ms, 네트워크 시간 제외)");
	console.table(api);
}

function fail(message) {
	console.error(message);
	process.exit(1);
}
