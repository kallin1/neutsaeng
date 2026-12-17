// D1 마이그레이션 적용.
//   node scripts/d1-migrate.mjs --local   로컬 개발 DB
//   node scripts/d1-migrate.mjs --remote  운영 DB
// `cf d1 migrations apply` 는 DB 이름이 아니라 ID 만 받으므로,
// cloudflare.config.ts 의 D1_DATABASE_ID 를 읽어 넘긴다(ID 를 한 곳에만 두기 위해).
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const PLACEHOLDER = "00000000-0000-4000-8000-000000000000";
const target = process.argv[2];
if (target !== "--local" && target !== "--remote") {
	console.error("사용법: node scripts/d1-migrate.mjs --local | --remote");
	process.exit(2);
}

const config = readFileSync(new URL("../cloudflare.config.ts", import.meta.url), "utf8");
const id = /D1_DATABASE_ID\s*=\s*"([^"]+)"/.exec(config)?.[1];
if (!id) {
	console.error("cloudflare.config.ts 에서 D1_DATABASE_ID 를 찾지 못했습니다.");
	process.exit(1);
}
if (target === "--remote" && id === PLACEHOLDER) {
	console.error("D1_DATABASE_ID 가 아직 자리표시자입니다. `npx cf d1 create --name neutsaeng-db` 후 ID 를 넣으세요.");
	process.exit(1);
}

const args = ["cf", "d1", "migrations", "apply", id, "--dir", "migrations"];
if (target === "--local") args.push("--local");

const result = spawnSync("npx", args, { stdio: "inherit", shell: process.platform === "win32" });
process.exit(result.status ?? 1);
