// 이용 현황 보고서(읽기 전용). 숫자만 센다. 목표 문구·한 줄 기록·표시 이름은 읽지 않는다.
//   node scripts/usage-report.mjs --remote   운영 DB (npx cf 로그인 필요)
//   node scripts/usage-report.mjs --local    로컬 개발 DB(.cloudflare/state)
//   --json 을 붙이면 표 대신 JSON 으로 낸다(날짜별로 저장해 비교할 때).
// 탈퇴한 사람은 행이 지워져 어느 표에도 잡히지 않는다.
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { addDays, deadlineOf, SERVICE_OPEN_DAY } from "../src/shared/day.ts";

const args = new Set(process.argv.slice(2));
const target = args.has("--remote") ? "remote" : args.has("--local") ? "local" : null;
if (!target) {
	console.error("사용법: node scripts/usage-report.mjs --remote | --local [--json]");
	process.exit(2);
}

// 정식 출시 시각(SERVICE_OPEN_DAY 의 시작 = 전날 판정일 마감). 이보다 먼저 가입했으면 베타.
const OPEN_MS = deadlineOf(addDays(SERVICE_OPEN_DAY, -1)).getTime();
// epoch ms → 판정일. 한국 04:00 경계 = UTC + 5시간의 날짜(src/shared/day.ts JUDGE_SHIFT_MS).
const judgeDay = (col) => `date(${col} / 1000, 'unixepoch', '+5 hours')`;

const SECTIONS = [
	{
		title: "가입 퍼널 (베타 = 정식 출시 전 가입)",
		sql: `
WITH u AS (
  SELECT id, CASE WHEN created_at < ${OPEN_MS} THEN '베타' ELSE '정식' END AS cohort,
    (SELECT COUNT(*) FROM checks c WHERE c.user_id = users.id) AS checks
  FROM users
)
SELECT cohort AS 구분,
  COUNT(*) AS 가입,
  SUM(EXISTS (SELECT 1 FROM goals g WHERE g.user_id = u.id)) AS 목표등록,
  SUM(checks >= 1) AS 체크1회이상,
  SUM(checks >= 3) AS 체크3회이상,
  SUM(EXISTS (SELECT 1 FROM results r WHERE r.user_id = u.id)) AS 결과
FROM u GROUP BY cohort
ORDER BY cohort`,
	},
	{
		title: "판정일별 (체크율 = 확정된 판정 중 성공, 오늘은 체크 수만)",
		sql: `
WITH
signup AS (SELECT ${judgeDay("created_at")} AS d, COUNT(*) AS n FROM users GROUP BY d),
goal AS (SELECT ${judgeDay("created_at")} AS d, COUNT(*) AS n FROM goals GROUP BY d),
chk AS (SELECT judge_date AS d, COUNT(*) AS n, SUM(note IS NOT NULL AND note <> '') AS memo FROM checks GROUP BY d),
judged AS (SELECT judge_date AS d, COUNT(*) AS n, SUM(success) AS s FROM judgments GROUP BY d),
days AS (SELECT d FROM signup UNION SELECT d FROM goal UNION SELECT d FROM chk UNION SELECT d FROM judged)
SELECT days.d AS 판정일,
  IFNULL(signup.n, 0) AS 가입,
  IFNULL(goal.n, 0) AS 목표등록,
  IFNULL(chk.n, 0) AS 체크,
  IFNULL(chk.memo, 0) AS 한줄기록,
  judged.n AS 판정참여,
  ROUND(100.0 * judged.s / judged.n, 1) AS 체크율
FROM days
LEFT JOIN signup ON signup.d = days.d
LEFT JOIN goal ON goal.d = days.d
LEFT JOIN chk ON chk.d = days.d
LEFT JOIN judged ON judged.d = days.d
ORDER BY days.d`,
	},
	{
		title: "참여 n일째 체크율 (리텐션, 목표 시작일 = 1일째)",
		sql: `
SELECT CAST(julianday(j.judge_date) - julianday(g.start_date) AS INTEGER) + 1 AS 몇일째,
  COUNT(*) AS 대상,
  SUM(j.success) AS 체크,
  ROUND(100.0 * SUM(j.success) / COUNT(*), 1) AS 체크율
FROM judgments j JOIN goals g ON g.user_id = j.user_id
WHERE j.judge_date >= g.start_date
GROUP BY 1 ORDER BY 1`,
	},
	{
		title: "체크 시각 (한국 시, 00~03시는 전날 몫)",
		sql: `
SELECT strftime('%H', checked_at / 1000, 'unixepoch', '+9 hours') AS 시,
  COUNT(*) AS 체크
FROM checks GROUP BY 1 ORDER BY 1`,
	},
	{
		title: "공유·베팅",
		sql: `
SELECT
  (SELECT COUNT(*) FROM goals) AS 목표,
  (SELECT COUNT(DISTINCT owner_id) FROM views) AS 친구가연목표,
  (SELECT COUNT(*) FROM views) AS 친구열람,
  (SELECT COUNT(DISTINCT owner_id) FROM bets) AS 베팅받은목표,
  (SELECT COUNT(*) FROM bets) AS 베팅,
  (SELECT COUNT(DISTINCT bettor_id) FROM bets) AS 베팅한사람,
  (SELECT COUNT(DISTINCT b.bettor_id) FROM bets b
    WHERE NOT EXISTS (SELECT 1 FROM goals g WHERE g.user_id = b.bettor_id)) AS 목표없이베팅만,
  (SELECT COUNT(*) FROM users u WHERE EXISTS (
    SELECT 1 FROM views v WHERE v.viewer_id = u.id AND v.first_viewed_at <= u.created_at + 600000
  )) AS 친구링크로가입_추정,
  (SELECT COUNT(*) FROM goals WHERE edited_at IS NOT NULL) AS 목표수정`,
	},
	{
		title: "로그인 수단",
		sql: `SELECT provider AS 수단, COUNT(DISTINCT user_id) AS 사람 FROM accounts GROUP BY provider ORDER BY 2 DESC`,
	},
	{
		title: "보여준 문구 출처 (ai = 그 자리에서 만든 AI 문구, spare = 사전 생성 문구, common = 공용 문구)",
		sql: `
SELECT kind AS 종류, COUNT(*) AS 보여줌,
  SUM(source = 'ai') AS ai, SUM(source = 'spare') AS spare, SUM(source = 'common') AS common,
  ROUND(100.0 * SUM(source = 'common') / COUNT(*), 1) AS 공용비율
FROM copies GROUP BY kind ORDER BY kind`,
	},
];

let rowsRead = null; // 운영 조회만: D1 무료 한도(하루 읽기 500만 행)에 드는 양
const results = target === "remote" ? queryRemote() : queryLocal();

if (args.has("--json")) {
	console.log(JSON.stringify({ at: new Date().toISOString(), target, sections: SECTIONS.map((s, i) => ({ title: s.title, rows: results[i] })) }, null, 2));
} else {
	SECTIONS.forEach((s, i) => {
		console.log(`\n■ ${s.title}`);
		if (results[i].length === 0) console.log("(없음)");
		else console.table(results[i]);
	});
	if (rowsRead !== null) console.log(`\n(이번 조회 D1 읽기 ${rowsRead}행)`);
}

function queryRemote() {
	const config = readFileSync(new URL("../cloudflare.config.ts", import.meta.url), "utf8");
	const id = /D1_DATABASE_ID\s*=\s*"([^"]+)"/.exec(config)?.[1];
	if (!id) fail("cloudflare.config.ts 에서 D1_DATABASE_ID 를 찾지 못했습니다.");
	// 셸을 거치지 않고 cf 를 node 로 직접 부른다(여러 줄 SQL 이 Windows 셸 따옴표에 깨지지 않게).
	const cf = new URL("../node_modules/cf/bin/cf", import.meta.url);
	const batch = JSON.stringify(SECTIONS.map((s) => ({ sql: s.sql })));
	const r = spawnSync(process.execPath, [fileURLToPath(cf), "d1", "query", id, "--batch", batch], {
		encoding: "utf8",
		maxBuffer: 64 * 1024 * 1024,
	});
	if (r.status !== 0) fail(r.stderr || r.stdout || "cf d1 query 실패");
	const out = JSON.parse(r.stdout.slice(r.stdout.indexOf("[")));
	if (out.length !== SECTIONS.length || out.some((x) => !x.success)) fail(`조회 결과가 이상합니다:\n${r.stdout}`);
	rowsRead = out.reduce((n, x) => n + (x.meta?.rows_read ?? 0), 0);
	return out.map((x) => x.results);
}

function queryLocal() {
	const dir = new URL("../.cloudflare/state/v3/d1/miniflare-D1DatabaseObject/", import.meta.url);
	let files = [];
	try {
		files = readdirSync(dir).filter((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite");
	} catch {
		// 아래에서 안내
	}
	if (files.length !== 1) fail("로컬 DB 를 찾지 못했습니다(없거나 여러 개). npm run db:migrate:local 을 먼저 실행하세요.");
	const db = new DatabaseSync(new URL(files[0], dir), { readOnly: true });
	try {
		return SECTIONS.map((s) => db.prepare(s.sql).all());
	} finally {
		db.close();
	}
}

function fail(message) {
	console.error(message);
	process.exit(1);
}
