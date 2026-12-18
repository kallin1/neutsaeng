import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCopy } from "./copy.ts";
import { createTestD1, type TestD1 } from "./d1-sqlite.test-helper.ts";
import type { AiServiceDeps } from "./deps.ts";
import { runPregen } from "./pregen.ts";
import { getAiUsed, touchLastSeen } from "./store.ts";

// 2026-12-24 12:00 KST = 03:00 UTC
const NOW = new Date(Date.UTC(2026, 11, 24, 3));
const TODAY = "2026-12-24";

let db: TestD1;

function aiBody(json: unknown): Response {
	return new Response(
		JSON.stringify({
			output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(json) }] }],
			moderation: { input: { flagged: false }, output: { flagged: false } },
		}),
	);
}

function deps(fetchImpl: () => Promise<Response>, over: Partial<AiServiceDeps> = {}): AiServiceDeps & {
	fetch: ReturnType<typeof vi.fn>;
} {
	return { db: db.d1, fetch: vi.fn(fetchImpl), apiKey: "test", aiCap: 100, aiEnabled: true, now: NOW, ...over } as never;
}

const pregenOk = () => aiBody({ praise: { text: "미리 칭찬", meme: null }, roast: { text: "미리 돌려까기", meme: null } });

function addUser(id: string, opts: { start?: string; end?: string; lastSeen?: string | null } = {}) {
	db.sql.prepare("INSERT INTO users (id, display_name, created_at) VALUES (?, ?, 0)").run(id, `이름${id}`);
	db.sql
		.prepare("INSERT INTO goals (user_id, text, start_date, end_date, created_at, updated_at) VALUES (?, ?, ?, ?, 0, 0)")
		.run(id, "매일 기타 연습", opts.start ?? "2026-12-22", opts.end ?? "2026-12-31");
	if (opts.lastSeen !== null) {
		db.sql.prepare("INSERT INTO last_seen (user_id, judge_date) VALUES (?, ?)").run(id, opts.lastSeen ?? TODAY);
	}
}

function addCheck(id: string, date: string, note: string | null = null) {
	db.sql.prepare("INSERT INTO checks (user_id, judge_date, checked_at, note) VALUES (?, ?, ?, ?)").run(id, date, 1, note);
}

function addJudgment(id: string, date: string, success: boolean) {
	db.sql.prepare("INSERT INTO judgments (user_id, judge_date, success) VALUES (?, ?, ?)").run(id, date, success ? 1 : 0);
}

function pregenRow(id: string, date = TODAY) {
	return db.sql.prepare("SELECT * FROM pregen_copies WHERE user_id = ? AND judge_date = ?").get(id, date) as
		| { status: string; attempts: number; praise_json: string | null; roast_json: string | null }
		| undefined;
}

beforeEach(() => {
	db = createTestD1();
});

describe("마이그레이션", () => {
	it("0001·0002 가 함께 적용된다", () => {
		const names = (db.sql.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map(
			(r) => r.name,
		);
		expect(names).toEqual(expect.arrayContaining(["copies", "pregen_copies", "last_seen", "pregen_metrics", "ai_usage"]));
	});
});

describe("touchLastSeen", () => {
	it("날짜가 바뀔 때만 앞으로 간다", async () => {
		addUser("a", { lastSeen: null });
		await touchLastSeen(db.d1, "a", "2026-12-23");
		await touchLastSeen(db.d1, "a", TODAY);
		await touchLastSeen(db.d1, "a", "2026-12-22");
		expect(db.sql.prepare("SELECT judge_date FROM last_seen WHERE user_id = 'a'").get()).toEqual({ judge_date: TODAY });
	});
});

describe("runPregen", () => {
	it("대상만 골라 문구 두 개를 저장하고 호출 수·지표를 더한다", async () => {
		addUser("ok");
		addUser("checked");
		addCheck("checked", TODAY);
		addUser("away", { lastSeen: "2026-12-20" });
		addUser("later", { start: "2026-12-25" });
		const d = deps(async () => pregenOk());

		const m = await runPregen(d);

		expect(d.fetch).toHaveBeenCalledTimes(1);
		expect(m).toMatchObject({ processed: 1, succeeded: 1, aiCalls: 1 });
		expect(pregenRow("ok")).toMatchObject({ status: "done", attempts: 1 });
		expect(JSON.parse(pregenRow("ok")!.praise_json!)).toEqual({ text: "미리 칭찬" });
		expect(pregenRow("checked")).toBeUndefined();
		expect(await getAiUsed(db.d1, TODAY)).toBe(1);
		expect(db.sql.prepare("SELECT processed, succeeded, ai_calls FROM pregen_metrics").get()).toEqual({
			processed: 1,
			succeeded: 1,
			ai_calls: 1,
		});
	});

	it("실패는 다음 실행에서 다시, 상한(3회)이 되면 더 고르지 않는다", async () => {
		addUser("u");
		const d = deps(async () => new Response("err", { status: 500 }));
		await runPregen(d);
		await runPregen(d);
		await runPregen(d);
		await runPregen(d);
		expect(d.fetch).toHaveBeenCalledTimes(3);
		expect(pregenRow("u")).toMatchObject({ status: "failed", attempts: 3 });
	});

	it("이미 만든 사람은 다시 부르지 않는다", async () => {
		addUser("u");
		const d = deps(async () => pregenOk());
		await runPregen(d);
		await runPregen(d);
		expect(d.fetch).toHaveBeenCalledTimes(1);
	});

	it("하루 상한에 닿았으면 아무도 부르지 않는다", async () => {
		addUser("u");
		db.sql.prepare("INSERT INTO ai_usage (judge_date, calls) VALUES (?, 100)").run(TODAY);
		const d = deps(async () => pregenOk());
		expect((await runPregen(d)).processed).toBe(0);
		expect(d.fetch).not.toHaveBeenCalled();
	});

	it("전날까지의 판정으로 진행 현황을 넣는다", async () => {
		addUser("u");
		addJudgment("u", "2026-12-22", true);
		addJudgment("u", "2026-12-23", true);
		const d = deps(async () => pregenOk());
		await runPregen(d);
		const body = JSON.parse((d.fetch.mock.calls[0]![1] as RequestInit).body as string) as {
			input: { role: string; content: string }[];
		};
		const data = JSON.parse(body.input.at(-1)!.content) as Record<string, unknown>;
		expect(data).toMatchObject({ dayIndex: 3, joinedDays: 10, successDays: 2, streak: 2 });
	});
});

describe("getCopy", () => {
	async function pregenFor(id: string) {
		await runPregen(deps(async () => pregenOk()));
		expect(pregenRow(id)?.status).toBe("done");
	}

	it("한 줄 기록 없이 체크했으면 사전 생성 칭찬을 저장하고 다음에도 같은 문구", async () => {
		addUser("u");
		await pregenFor("u");
		addCheck("u", TODAY);
		const d = deps(async () => aiBody({ text: "새 칭찬", meme: null }));

		const first = await getCopy(d, "u", TODAY);
		const again = await getCopy(d, "u", TODAY);

		expect(first).toEqual({ kind: "praise", text: "미리 칭찬", source: "spare" });
		expect(again).toEqual(first);
		expect(d.fetch).not.toHaveBeenCalled();
	});

	it("한 줄 기록을 쓰면 재생성하고 AI 호출 수를 더한다", async () => {
		addUser("u");
		await pregenFor("u");
		addCheck("u", TODAY, "손가락 아픔");
		const d = deps(async () => aiBody({ text: "기타 장인 등장", meme: null }));

		expect(await getCopy(d, "u", TODAY)).toEqual({ kind: "praise", text: "기타 장인 등장", source: "ai" });
		expect(await getAiUsed(db.d1, TODAY)).toBe(2);
	});

	it("재생성이 실패하면 사전 생성 칭찬(이유 기록)", async () => {
		addUser("u");
		await pregenFor("u");
		addCheck("u", TODAY, "손가락 아픔");
		const d = deps(async () => new Response("err", { status: 500 }));
		expect(await getCopy(d, "u", TODAY)).toEqual({ kind: "praise", text: "미리 칭찬", source: "spare", reason: "ai_error" });
	});

	it("실패 확정된 날은 사전 생성 돌려까기", async () => {
		addUser("u");
		await pregenFor("u");
		addJudgment("u", TODAY, false);
		const tomorrow = new Date(Date.UTC(2026, 11, 25, 3));
		const d = deps(async () => aiBody({ text: "x", meme: null }), { now: tomorrow });
		expect(await getCopy(d, "u", TODAY)).toEqual({ kind: "roast", text: "미리 돌려까기", source: "spare" });
		expect(d.fetch).not.toHaveBeenCalled();
	});

	it("사전 생성 문구가 없으면 조회 시점 생성", async () => {
		addUser("u");
		addCheck("u", TODAY);
		const d = deps(async () => aiBody({ text: "지금 만든 칭찬", meme: null }));
		expect(await getCopy(d, "u", TODAY)).toEqual({ kind: "praise", text: "지금 만든 칭찬", source: "ai" });
	});

	it("체크도 판정도 없거나 목표 기간 밖·미래 날짜면 null", async () => {
		addUser("u");
		const d = deps(async () => aiBody({ text: "x", meme: null }));
		expect(await getCopy(d, "u", TODAY)).toBeNull();
		expect(await getCopy(d, "u", "2026-12-21")).toBeNull();
		expect(await getCopy(d, "u", "2026-12-25")).toBeNull();
		expect(await getCopy(d, "nobody", TODAY)).toBeNull();
		expect(d.fetch).not.toHaveBeenCalled();
	});
});
