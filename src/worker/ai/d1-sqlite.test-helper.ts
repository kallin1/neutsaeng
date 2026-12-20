// 테스트 전용: node:sqlite 로 D1 을 흉내 낸다(실제 마이그레이션 SQL 을 그대로 적용).
// D1 에서 쓰는 부분(prepare·bind·first·all·run·batch)만 구현한다.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

type Value = string | number | null;

class Statement {
	constructor(
		readonly db: DatabaseSync,
		readonly sql: string,
		readonly params: Value[] = [],
	) {}

	bind(...values: unknown[]): Statement {
		return new Statement(this.db, this.sql, values as Value[]);
	}

	async first<T>(): Promise<T | null> {
		return (this.db.prepare(this.sql).get(...(this.params as SQLInputValue[])) as T | undefined) ?? null;
	}

	async all<T>(): Promise<{ results: T[]; success: true; meta: { changes: number } }> {
		return this.exec<T>();
	}

	async run(): Promise<{ results: never[]; success: true; meta: { changes: number } }> {
		const r = this.db.prepare(this.sql).run(...(this.params as SQLInputValue[]));
		return { results: [], success: true, meta: { changes: Number(r.changes) } };
	}

	exec<T>(): { results: T[]; success: true; meta: { changes: number } } {
		const stmt = this.db.prepare(this.sql);
		if (/^\s*(SELECT|WITH)/i.test(this.sql) || /\bRETURNING\b/i.test(this.sql)) {
			return { results: stmt.all(...(this.params as SQLInputValue[])) as T[], success: true, meta: { changes: 0 } };
		}
		const r = stmt.run(...(this.params as SQLInputValue[]));
		return { results: [], success: true, meta: { changes: Number(r.changes) } };
	}
}

export interface TestD1 {
	d1: D1Database;
	sql: DatabaseSync;
}

/** 빈 메모리 DB에 migrations/*.sql 을 순서대로 적용한다. */
export function createTestD1(): TestD1 {
	const sql = new DatabaseSync(":memory:");
	const dir = fileURLToPath(new URL("../../../migrations/", import.meta.url).href);
	for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
		sql.exec(readFileSync(join(dir, file), "utf8"));
	}
	const d1 = {
		prepare: (q: string) => new Statement(sql, q),
		batch: async (stmts: Statement[]) => {
			sql.exec("BEGIN");
			try {
				const out = stmts.map((s) => s.exec());
				sql.exec("COMMIT");
				return out;
			} catch (e) {
				sql.exec("ROLLBACK");
				throw e;
			}
		},
	};
	return { d1: d1 as unknown as D1Database, sql };
}
