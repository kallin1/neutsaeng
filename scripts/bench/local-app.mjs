// 벤치마크용: 운영 빌드를 로컬에서 띄운다. 운영 서버와 운영 DB 는 쓰지 않는다.
// 요청 수 제한은 한 PC 에서 많은 사람을 흉내 내면 걸리므로, 빌드 결과에서만 풀어 둔다.
import { spawn, spawnSync } from "node:child_process";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const OUTPUT = ".cloudflare/output/v1/workers/default/worker.config.json";
const D1_DIR = ".cloudflare/state/v3/d1/miniflare-D1DatabaseObject";
const NO_LIMIT = { limit: 1_000_000, period: 60 };

function run(dir, command) {
	const r = spawnSync(command, { cwd: dir, shell: true, encoding: "utf8" });
	if (r.status !== 0) throw new Error(`${command}\n${r.stdout}\n${r.stderr}`);
}

/** 로컬 D1 파일(goals 표가 있는 것)을 연다. 서버가 꺼져 있을 때만 쓴다. */
export function openLocalDb(dir) {
	for (const file of readdirSync(join(dir, D1_DIR)).filter((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite")) {
		const db = new DatabaseSync(join(dir, D1_DIR, file));
		if (db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'goals'").get()) return db;
		db.close();
	}
	throw new Error("로컬 D1 이 없습니다. npm run db:migrate:local 을 먼저 실행하세요.");
}

export function buildApp(dir, origin) {
	run(dir, "npm run db:migrate:local");
	run(dir, "npx vite build");
	const path = join(dir, OUTPUT);
	const config = JSON.parse(readFileSync(path, "utf8"));
	config.env.APP_ORIGIN.value = origin;
	config.env.RATE_LIMITS.value = { ip: NO_LIMIT, user: NO_LIMIT, strict: NO_LIMIT };
	for (const name of ["RL_IP", "RL_USER", "RL_STRICT"]) config.env[name].simple = NO_LIMIT;
	writeFileSync(path, JSON.stringify(config));
}

export async function startApp(dir, port) {
	const vite = join(dir, "node_modules/vite/bin/vite.js");
	const child = spawn(process.execPath, [vite, "preview", "--port", String(port), "--strictPort"], { cwd: dir, stdio: "ignore" });
	const stop = () => {
		if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"]);
		else child.kill();
	};
	for (let i = 0; i < 120; i++) {
		if (child.exitCode !== null) break;
		const ok = await fetch(`http://localhost:${port}/api/health`).then((r) => r.ok, () => false);
		if (ok) return stop;
		await new Promise((r) => setTimeout(r, 250));
	}
	stop();
	throw new Error("로컬 서버가 뜨지 않았습니다.");
}

/** 목표가 있는 사용자와 로그인 세션을 count 명 만든다. 앞서 벤치마크가 만든 사용자는 지운다. */
export function seedSessions(dir, count) {
	const key = /^SESSION_SIGNING_KEY=(.+)$/m.exec(readFileSync(join(dir, ".dev.vars"), "utf8"))?.[1]?.trim();
	if (!key) throw new Error(".dev.vars 에 SESSION_SIGNING_KEY 가 없습니다.");
	const db = openLocalDb(dir);
	const now = Date.now();
	const day = 86_400_000;
	const sessions = [];
	db.exec("PRAGMA foreign_keys = ON; BEGIN; DELETE FROM users WHERE id LIKE 'bench-%';");
	const user = db.prepare("INSERT INTO users (id, display_name, created_at) VALUES (?, '벤치', ?)");
	const account = db.prepare("INSERT INTO accounts (provider, provider_user_id, user_id) VALUES ('kakao', ?1, ?1)");
	const goal = db.prepare(
		"INSERT INTO goals (user_id, text, start_date, end_date, bet_deadline_date, created_at, updated_at) VALUES (?1, '벤치 목표', '2026-12-26', '2026-12-31', '2026-12-28', ?2, ?2)",
	);
	const refresh = db.prepare("INSERT INTO refresh_sessions (token_hash, user_id, issued_at, expires_at) VALUES (?, ?, ?, ?)");
	for (let i = 0; i < count; i++) {
		const id = `bench-${randomUUID()}`;
		const refreshToken = randomBytes(32).toString("base64url");
		user.run(id, now);
		account.run(id);
		goal.run(id, now);
		refresh.run(createHash("sha256").update(refreshToken).digest("hex"), id, now, now + 30 * day);
		const body = `${Buffer.from(id).toString("base64url")}.${now + day}`;
		sessions.push({ access: `${body}.${createHmac("sha256", key).update(body).digest("base64url")}`, refresh: refreshToken });
	}
	db.exec("COMMIT");
	db.close();
	return sessions;
}

export function percentiles(values) {
	const v = [...values].sort((a, b) => a - b);
	const p = (q) => Math.round(v[Math.max(0, Math.ceil(q * v.length) - 1)]);
	return { n: v.length, p50: p(0.5), p75: p(0.75), p95: p(0.95) };
}
