// 사전 생성 하루치 부하 테스트(과제 3). 로컬 D1(Miniflare)과 가짜 AI 로 돌리고 운영은 쓰지 않는다.
//   node scripts/bench/pregen-day.mjs --target <비교할 작업 폴더> [--users 22,500,1000,3000]
// 그 폴더의 cron 주기와 runPregen 을 그대로 써서 하루 동안 읽은 D1 행 수(meta.rows_read)를 더한다.
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";

const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const dir = resolve(option("--target", "."));
const sizes = option("--users", "22,500,1000,3000").split(",").map(Number);
const { runPregen } = await import(pathToFileURL(join(dir, "src/worker/ai/pregen.ts")).href);
const cron = /PREGEN_CRON = "([^"]+)"/.exec(readFileSync(join(dir, "cloudflare.config.ts"), "utf8"))[1];

const TODAY = "2026-12-29";
const AI_CAP = 3000;
const FREE_ROWS_PER_DAY = 5_000_000;

// 그날 cron 이 도는 시각들. 분은 "*" 나 "*/N", 시는 "A-B" 꼴만 쓴다.
function runTimes() {
	const [minute, hours] = cron.split(" ");
	const step = minute === "*" ? 1 : Number(/^\*\/(\d+)$/.exec(minute)[1]);
	const [from, to] = hours.split("-").map(Number);
	const times = [];
	for (let h = from; h <= to; h++) for (let m = 0; m < 60; m += step) times.push(new Date(Date.UTC(2026, 11, 29, h, m)));
	return times;
}

/** 읽은 행 수를 세는 D1. first() 는 meta 를 주지 않아 all() 로 바꿔 센다. */
function counted(db) {
	const count = { rows: 0, queries: 0 };
	const add = (r) => {
		count.rows += r.meta.rows_read;
		count.queries += 1;
		return r;
	};
	const wrap = (stmt) => ({
		stmt,
		bind: (...values) => wrap(stmt.bind(...values)),
		all: async () => add(await stmt.all()),
		run: async () => add(await stmt.run()),
		first: async () => add(await stmt.all()).results[0] ?? null,
	});
	return { count, db: { prepare: (sql) => wrap(db.prepare(sql)), batch: async (list) => (await db.batch(list.map((s) => s.stmt))).map(add) } };
}

// 어떤 말투가 뽑혀도 검사를 통과하게 문자 짤 자막까지 넣는다(다른 말투에서는 자막만 버려진다).
const copy = (text, memeId) => ({ text, meme: { memeId, top: "오늘 했어?", bottom: "했지" } });
const fakeAi = async () =>
	Response.json({
		output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ praise: copy("오늘도 해냈네", "praise-cry"), roast: copy("어제는 쉬었네", "chat-no-reply") }) }] }],
		moderation: { input: { flagged: false }, output: { flagged: false } },
	});

async function seed(db, users) {
	for (const file of readdirSync(join(dir, "migrations")).filter((f) => f.endsWith(".sql")).sort()) {
		const sql = readFileSync(join(dir, "migrations", file), "utf8").replace(/--.*$/gm, "");
		await db.batch(sql.split(";").map((s) => s.trim()).filter(Boolean).map((s) => db.prepare(s)));
	}
	const ids = JSON.stringify(Array.from({ length: users }, (_, i) => `u${String(i).padStart(5, "0")}`));
	await db.batch([
		db.prepare("INSERT INTO users (id, display_name, created_at) SELECT value, '벤치', 0 FROM json_each(?)").bind(ids),
		db.prepare("INSERT INTO goals (user_id, text, start_date, end_date, bet_deadline_date, created_at, updated_at) SELECT value, '매일 운동', '2026-12-26', '2026-12-31', '2026-12-28', 0, 0 FROM json_each(?)").bind(ids),
		db.prepare("INSERT INTO last_seen (user_id, judge_date) SELECT value, '2026-12-28' FROM json_each(?)").bind(ids),
	]);
}

const times = runTimes();

async function simulate(users) {
	const mf = new Miniflare(convertV4MiniflareOptions({ modules: true, script: "export default {}", d1Databases: ["DB"] }));
	try {
		const raw = await mf.getD1Database("DB");
		await seed(raw, users);
		const { count, db } = counted(raw);
		let finishedAt = null;
		let made = 0;
		for (const now of times) {
			const m = await runPregen({ db, fetch: fakeAi, apiKey: "x", safetyKey: "", aiCap: AI_CAP, aiEnabled: true, now });
			made += m.succeeded;
			if (made === Math.min(users, AI_CAP) && !finishedAt) finishedAt = now;
		}
		return {
			활성사용자: users,
			cron실행: times.length,
			만든문구: made,
			다만든시각_한국: finishedAt ? new Date(finishedAt.getTime() + 9 * 3_600_000).toISOString().slice(11, 16) : "못 끝냄",
			D1쿼리: count.queries,
			D1읽은행: count.rows,
			무료한도비율: `${((count.rows / FREE_ROWS_PER_DAY) * 100).toFixed(1)}%`,
		};
	} finally {
		await mf.dispose();
	}
}

// 시간이 아니라 행 수를 재므로 규모별로 동시에 돌려도 결과가 같다.
const rows = await Promise.all(sizes.map(simulate));
if (args.includes("--json")) console.log(JSON.stringify({ dir, cron, date: TODAY, rows }, null, 2));
else {
	console.log(`\n■ 사전 생성 하루치 (cron "${cron}")`);
	console.table(rows);
}
