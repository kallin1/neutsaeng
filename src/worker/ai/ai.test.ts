import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COPY_CLAIM_TTL_MS, COPY_WAIT_TRIES, getCopy } from "./copy.ts";
import { createTestD1, type TestD1 } from "./d1-sqlite.test-helper.ts";
import type { AiServiceDeps } from "./deps.ts";
import { PREGEN_CLAIM_TTL_MS, runPregen } from "./pregen.ts";
import { getAiUsed } from "./store.ts";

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

// 말투는 무작위로 고르므로 테스트에서는 주접(hype)으로 고정한다
beforeEach(() => {
	vi.spyOn(Math, "random").mockReturnValue(0.99);
});
afterEach(() => {
	vi.restoreAllMocks();
});

describe("마이그레이션", () => {
	it("0001~0003 이 함께 적용된다", () => {
		const names = (db.sql.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map(
			(r) => r.name,
		);
		expect(names).toEqual(expect.arrayContaining(["copies", "pregen_copies", "last_seen", "pregen_metrics", "ai_usage"]));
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

	describe("실행이 겹칠 때", () => {
		function claim(id: string, claimedAt: number) {
			db.sql
				.prepare("INSERT INTO pregen_copies (user_id, judge_date, status, attempts, updated_at, claimed_at) VALUES (?, ?, 'none', 0, 0, ?)")
				.run(id, TODAY, claimedAt);
		}
		const claimedAt = (id: string) =>
			(db.sql.prepare("SELECT claimed_at FROM pregen_copies WHERE user_id = ? AND judge_date = ?").get(id, TODAY) as {
				claimed_at: number | null;
			}).claimed_at;

		it("동시에 두 번 돌아도 같은 사람은 한 번만 부른다", async () => {
			addUser("u");
			const d = deps(async () => pregenOk());
			const [a, b] = await Promise.all([runPregen(d), runPregen(d)]);
			expect(d.fetch).toHaveBeenCalledTimes(1);
			expect(a.processed + b.processed).toBe(1);
			expect(pregenRow("u")).toMatchObject({ status: "done", attempts: 1 });
			expect(await getAiUsed(db.d1, TODAY)).toBe(1);
		});

		it("다른 실행이 잡고 있는 사람은 건너뛰고 다른 사람을 고른다", async () => {
			addUser("busy");
			addUser("free");
			claim("busy", NOW.getTime() - 60_000);
			const d = deps(async () => pregenOk());
			const m = await runPregen(d);
			expect(m.processed).toBe(1);
			expect(pregenRow("free")).toMatchObject({ status: "done" });
			expect(pregenRow("busy")).toMatchObject({ status: "none", attempts: 0 });
		});

		it("잡은 지 오래됐으면(앞 실행이 죽음) 다시 잡아 처리한다", async () => {
			addUser("u");
			claim("u", NOW.getTime() - PREGEN_CLAIM_TTL_MS);
			const d = deps(async () => pregenOk());
			await runPregen(d);
			expect(pregenRow("u")).toMatchObject({ status: "done", attempts: 1 });
		});

		it("AI 를 부르는 사이 목표를 고쳤으면 예전 목표로 만든 문구를 저장하지 않고, 다음 실행이 새 목표로 만든다", async () => {
			addUser("u");
			// PUT /api/goal 처럼 목표를 바꾸고 오늘 사전 생성 행을 지운다.
			const editGoal = () => {
				db.sql.prepare("UPDATE goals SET text = ?, edited_at = 1 WHERE user_id = ?").run("매일 피아노 연습", "u");
				db.sql.prepare("DELETE FROM pregen_copies WHERE user_id = ? AND judge_date = ?").run("u", TODAY);
			};
			const first = deps(async () => {
				editGoal();
				return pregenOk();
			});
			await runPregen(first);
			expect(pregenRow("u")).toBeUndefined();

			const second = deps(async () => pregenOk());
			await runPregen(second);
			expect(pregenRow("u")).toMatchObject({ status: "done", attempts: 1 });
			expect(String(second.fetch.mock.calls[0]?.[1]?.body)).toContain("매일 피아노 연습");
		});

		it("목표를 고친 뒤 실패 상태도 남기지 않는다", async () => {
			addUser("u");
			const d = deps(async () => {
				db.sql.prepare("UPDATE goals SET text = ? WHERE user_id = ?").run("새 목표", "u");
				db.sql.prepare("DELETE FROM pregen_copies WHERE user_id = ? AND judge_date = ?").run("u", TODAY);
				return new Response("err", { status: 500 });
			});
			await runPregen(d);
			expect(pregenRow("u")).toBeUndefined();
		});

		it("결과를 저장하면 잡은 표시를 비운다", async () => {
			addUser("u");
			await runPregen(deps(async () => new Response("err", { status: 500 })));
			expect(pregenRow("u")).toMatchObject({ status: "failed" });
			expect(claimedAt("u")).toBeNull();
		});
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

		expect(await getCopy(d, "u", TODAY, { praiseStyle: "note" })).toEqual({
			kind: "praise",
			text: "기타 장인 등장",
			source: "ai",
			style: "note",
		});
		expect(await getAiUsed(db.d1, TODAY)).toBe(2);
	});

	it("사전 생성과 실시간 모두 그 사람이 그날 전에 본 문구만 최근 것부터 셋을 넣는다", async () => {
		addUser("u");
		addUser("other");
		const add = db.sql.prepare(
			"INSERT INTO copies (user_id, judge_date, kind, text, image_id, meme_top, meme_bottom, created_at) VALUES (?, ?, 'praise', ?, ?, ?, ?, 0)",
		);
		for (const day of ["20", "21", "22"]) add.run("u", `2026-12-${day}`, `문구${day}`, null, null, null);
		add.run("u", "2026-12-23", "문구23", "praise-cry", "위", "아래");
		add.run("other", "2026-12-23", "남의 문구", null, null, null);
		const recentOf = (d: ReturnType<typeof deps>) =>
			d.fetch.mock.calls.map((c) => JSON.parse(JSON.parse((c as unknown as [string, RequestInit])[1].body as string).input.at(-1).content).recentCopies);
		const mine = ["위 / 아래 / 문구23", "문구22", "문구21"];

		const pregen = deps(async () => pregenOk());
		await runPregen(pregen);
		expect(recentOf(pregen)).toEqual(expect.arrayContaining([mine, ["남의 문구"]]));

		addCheck("u", TODAY, "손가락 아픔");
		const realtime = deps(async () => aiBody({ text: "새 문구", meme: null }));
		await getCopy(realtime, "u", TODAY);
		expect(recentOf(realtime)).toEqual([mine]);
	});

	it("AI 칭찬의 스타일을 저장하고, 다시 열면 저장된 스타일까지 그대로 돌려준다", async () => {
		addUser("u");
		addCheck("u", TODAY, "손가락 아픔");
		const d = deps(async () => aiBody({ text: "인정? 어 인정", meme: null }));
		const first = await getCopy(d, "u", TODAY, { praiseStyle: "meme" });
		expect(first?.style).toBe("meme");
		expect(db.sql.prepare("SELECT style FROM copies WHERE user_id = ? AND judge_date = ?").get("u", TODAY)).toEqual({ style: "meme" });
		expect(await getCopy(d, "u", TODAY)).toEqual(first);
		expect(d.fetch).toHaveBeenCalledTimes(1);
	});

	it("사전 생성·공용 문구는 스타일 없이 저장한다", async () => {
		addUser("u");
		addCheck("u", TODAY);
		await getCopy(deps(async () => new Response("err", { status: 500 })), "u", TODAY);
		expect(db.sql.prepare("SELECT source, style FROM copies WHERE user_id = ?").get("u")).toEqual({ source: "common", style: null });
	});

	it("목표를 고치기 전 판정은 성공 일수와 연속 성공에 넣지 않는다", async () => {
		addUser("u", { start: "2026-12-23" });
		for (const day of ["20", "21", "22", "23"]) addJudgment("u", `2026-12-${day}`, true);
		const progressSent = (d: ReturnType<typeof deps>) =>
			JSON.parse(JSON.parse((d.fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as string).input.at(-1).content);
		const pregen = deps(async () => pregenOk());
		await runPregen(pregen);
		expect(progressSent(pregen)).toMatchObject({ dayIndex: 2, successDays: 1, streak: 1 });

		addCheck("u", TODAY, "손가락 아픔");
		const realtime = deps(async () => aiBody({ text: "새 문구", meme: null }));
		await getCopy(realtime, "u", TODAY);
		expect(progressSent(realtime)).toMatchObject({ dayIndex: 2, successDays: 1, streak: 1 });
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

	describe("오늘을 실패로 남긴 사람", () => {
		const addFail = () => db.sql.prepare("INSERT INTO day_fails (user_id, judge_date, failed_at) VALUES ('u', ?, 1)").run(TODAY);
		const pregenRoast = (text: string) =>
			runPregen(deps(async () => aiBody({ praise: { text: "미리 칭찬", meme: null }, roast: { text, meme: null } })));

		it("그날 바로 사전 생성 돌려까기를 '오늘'로 바꿔 저장하고, 다음 날에도 같은 문구", async () => {
			addUser("u");
			await pregenRoast("어제는 기타가 쉬었대요");
			addFail();
			const d = deps(async () => aiBody({ text: "x", meme: null }));
			const first = await getCopy(d, "u", TODAY);
			expect(first).toEqual({ kind: "roast", text: "오늘은 기타가 쉬었대요", source: "spare" });
			expect(await getCopy({ ...d, now: new Date(Date.UTC(2026, 11, 25, 3)) }, "u", TODAY)).toEqual(first);
			expect(d.fetch).not.toHaveBeenCalled();
		});

		it("바꿀 수 없는 문구면 공용 문구", async () => {
			addUser("u");
			await pregenRoast("어제의 너는 오늘의 너를 믿었어");
			addFail();
			const copy = await getCopy(deps(async () => aiBody({ text: "x", meme: null })), "u", TODAY);
			expect(copy).toMatchObject({ kind: "roast", source: "common" });
			expect(copy?.text).not.toContain("어제");
		});

		it("사전 생성 문구가 없으면 지금 만든 문구도 '오늘'로, AI 가 안 되면 공용 문구", async () => {
			addUser("u");
			addFail();
			expect(await getCopy(deps(async () => aiBody({ text: "기타가 어제 휴가 갔대요", meme: null })), "u", TODAY)).toEqual({
				kind: "roast",
				text: "기타가 오늘 휴가 갔대요",
				source: "ai",
			});
			db.sql.prepare("DELETE FROM copies").run();
			const down = await getCopy(deps(async () => new Response("err", { status: 500 })), "u", TODAY);
			expect(down).toMatchObject({ kind: "roast", source: "common", reason: "ai_error" });
			expect(down?.text).not.toContain("어제");
		});

		it("다음 날 처음 보면 '어제' 그대로다", async () => {
			addUser("u");
			await pregenRoast("어제는 기타가 쉬었대요");
			addFail();
			const d = deps(async () => aiBody({ text: "x", meme: null }), { now: new Date(Date.UTC(2026, 11, 25, 3)) });
			expect((await getCopy(d, "u", TODAY))?.text).toBe("어제는 기타가 쉬었대요");
		});

		it("사전 생성에서 뺀다", async () => {
			addUser("u");
			addFail();
			const d = deps(async () => pregenOk());
			await runPregen(d);
			expect(d.fetch).not.toHaveBeenCalled();
		});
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

describe("getCopy 동시 요청과 하루 상한", () => {
	const later = <T>(ms: number, value: () => T) => new Promise<T>((resolve) => setTimeout(() => resolve(value()), ms));
	const claimRow = (id: string) => db.sql.prepare("SELECT * FROM copy_claims WHERE user_id = ?").get(id);

	it("같은 사람이 동시에 두 번 요청해도 AI 는 한 번만 부르고 둘 다 같은 문구", async () => {
		addUser("u");
		addCheck("u", TODAY, "손가락 아픔");
		const d = deps(() => later(30, () => aiBody({ text: "한 번만 만든 칭찬", meme: null })), { sleep: (ms) => later(ms / 50, () => undefined) });
		const [a, b] = await Promise.all([getCopy(d, "u", TODAY), getCopy(d, "u", TODAY)]);
		expect(d.fetch).toHaveBeenCalledTimes(1);
		expect(a).toEqual(b);
		expect(a?.text).toBe("한 번만 만든 칭찬");
		expect(await getAiUsed(db.d1, TODAY)).toBe(1);
		expect(claimRow("u")).toBeUndefined();
	});

	it("기다려도 저장되지 않으면 AI 없이 대체 문구로 정해 저장한다(보인 문구가 다시 열 때도 같게)", async () => {
		addUser("u");
		addCheck("u", TODAY);
		db.sql.prepare("INSERT INTO copy_claims (user_id, judge_date, claimed_at) VALUES (?, ?, ?)").run("u", TODAY, NOW.getTime() - 1000);
		const sleep = vi.fn(async () => undefined);
		const d = deps(async () => aiBody({ text: "x", meme: null }), { sleep });
		const copy = await getCopy(d, "u", TODAY);
		expect(copy).toMatchObject({ kind: "praise", source: "common", reason: "ai_off" });
		expect(sleep).toHaveBeenCalledTimes(COPY_WAIT_TRIES);
		expect(d.fetch).not.toHaveBeenCalled();
		expect(db.sql.prepare("SELECT source FROM copies WHERE user_id = ?").get("u")).toMatchObject({ source: "common" });
	});

	it("settle: 만드는 중이어도 기다리지 않고 AI 없이 정해 저장, 늦게 끝난 AI 문구는 남지 않는다", async () => {
		addUser("u");
		addCheck("u", TODAY, "손가락 아픔");
		const d = deps(() => later(30, () => aiBody({ text: "늦은 칭찬", meme: null })));
		const slow = getCopy(d, "u", TODAY);
		const settled = await getCopy(d, "u", TODAY, { settle: true });
		expect(settled).toMatchObject({ kind: "praise", source: "common", reason: "ai_off" });
		// 늦게 끝난 요청도 먼저 저장된 문구를 돌려준다
		expect(await slow).toEqual(settled);
		expect(await getCopy(d, "u", TODAY)).toEqual(settled);
	});

	it("settle: 이미 저장된 문구가 있으면 그대로", async () => {
		addUser("u");
		addCheck("u", TODAY, "손가락 아픔");
		const d = deps(async () => aiBody({ text: "먼저 온 칭찬", meme: null }));
		const first = await getCopy(d, "u", TODAY);
		expect(await getCopy(d, "u", TODAY, { settle: true })).toEqual(first);
	});

	it("잡은 지 오래됐으면(앞 요청이 죽음) 다시 잡아 만든다", async () => {
		addUser("u");
		addCheck("u", TODAY);
		db.sql.prepare("INSERT INTO copy_claims (user_id, judge_date, claimed_at) VALUES (?, ?, ?)").run("u", TODAY, NOW.getTime() - COPY_CLAIM_TTL_MS);
		const d = deps(async () => aiBody({ text: "다시 만든 칭찬", meme: null }));
		expect(await getCopy(d, "u", TODAY)).toMatchObject({ text: "다시 만든 칭찬", source: "ai" });
		expect(claimRow("u")).toBeUndefined();
	});

	it("상한이 1이면 여러 사람이 동시에 요청해도 AI 는 한 번만 부른다", async () => {
		for (const id of ["a", "b", "c"]) {
			addUser(id);
			addCheck(id, TODAY);
		}
		const d = deps(() => later(10, () => aiBody({ text: "칭찬", meme: null })), { aiCap: 1 });
		const copies = await Promise.all(["a", "b", "c"].map((id) => getCopy(d, id, TODAY)));
		expect(d.fetch).toHaveBeenCalledTimes(1);
		expect(copies.filter((c) => c?.source === "ai")).toHaveLength(1);
		expect(copies.filter((c) => c?.reason === "ai_off")).toHaveLength(2);
		expect(await getAiUsed(db.d1, TODAY)).toBe(1);
	});

	it("AI 를 부르지 못한 요청(상한 0)은 호출 수를 늘리지 않는다", async () => {
		addUser("u");
		addCheck("u", TODAY);
		const d = deps(async () => aiBody({ text: "x", meme: null }), { aiCap: 0 });
		expect(await getCopy(d, "u", TODAY)).toMatchObject({ source: "common", reason: "ai_off" });
		expect(await getAiUsed(db.d1, TODAY)).toBe(0);
	});

	it("AI 가 실패해도 부른 1회는 센다", async () => {
		addUser("u");
		addCheck("u", TODAY);
		await getCopy(deps(async () => new Response("err", { status: 500 })), "u", TODAY);
		expect(await getAiUsed(db.d1, TODAY)).toBe(1);
	});

	it("사전 생성과 조회 시점 생성이 겹쳐도 상한을 넘지 않는다", async () => {
		addUser("p");
		addUser("v");
		addCheck("v", TODAY);
		const d = deps(() => later(10, () => pregenOk()), { aiCap: 1 });
		await Promise.all([runPregen(d), getCopy(d, "v", TODAY)]);
		expect(d.fetch).toHaveBeenCalledTimes(1);
		expect(await getAiUsed(db.d1, TODAY)).toBe(1);
	});

	it("사전 생성은 미리 뺀 몫 중 잡지 못한 사람만큼 돌려놓는다", async () => {
		addUser("u");
		const d = deps(async () => pregenOk());
		const [a, b] = await Promise.all([runPregen(d), runPregen(d)]);
		expect(a.processed + b.processed).toBe(1);
		expect(await getAiUsed(db.d1, TODAY)).toBe(1);
	});
});

describe("베팅 현황", () => {
	function addBettor(id: string, name: string) {
		db.sql.prepare("INSERT INTO users (id, display_name, created_at) VALUES (?, ?, 0)").run(id, name);
	}

	function addBet(ownerId: string, bettorId: string | null, pick: "success" | "fail", at: number, goalRound = 0) {
		db.sql
			.prepare("INSERT INTO bets (owner_id, bettor_id, goal_round, pick, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?)")
			.run(ownerId, bettorId, goalRound, pick, at);
	}

	const setDeadline = (id: string, date: string) => db.sql.prepare("UPDATE goals SET bet_deadline_date = ? WHERE user_id = ?").run(date, id);

	function promptData(d: ReturnType<typeof deps>, call = 0): { bets: unknown } {
		const body = JSON.parse((d.fetch.mock.calls[call]![1] as RequestInit).body as string) as { input: { content: string }[] };
		return JSON.parse(body.input.at(-1)!.content) as { bets: unknown };
	}

	/** 사람 다섯이 건다: 탈퇴(이름 없음), 기본 이름, 이름 셋(최근 순 다솜·나래·가람). 고치기 전 목표에 건 사람은 세지 않는다. */
	function addBets(ownerId: string) {
		for (const [id, name] of [["b1", "가람"], ["b2", "나래"], ["b3", "다솜"], ["b4", "참여자"], ["b5", "라온"]] as const) addBettor(id, name);
		addBet(ownerId, "b1", "success", 1);
		addBet(ownerId, "b2", "fail", 2);
		addBet(ownerId, "b3", "success", 3);
		addBet(ownerId, "b4", "fail", 4);
		addBet(ownerId, null, "fail", 5);
		db.sql.prepare("UPDATE goals SET edited_at = 1 WHERE user_id = ?").run(ownerId);
		db.sql.prepare("UPDATE bets SET goal_round = 1 WHERE owner_id = ?").run(ownerId);
		addBet(ownerId, "b5", "success", 9, 0);
	}

	const expected = { success: 2, fail: 3, bettorNames: ["다솜", "나래", "가람"] };

	it("사전 생성은 베팅 마감일이 지난 사람만 지금 목표에 건 베팅 수와 최근 이름 셋을 넣는다", async () => {
		addUser("closed");
		setDeadline("closed", "2026-12-23");
		addBets("closed");
		const d = deps(async () => pregenOk());
		await runPregen(d);
		expect(promptData(d).bets).toEqual(expected);
	});

	it("사전 생성은 베팅 마감일 당일(아직 바뀔 수 있음)이면 넣지 않는다", async () => {
		addUser("open");
		setDeadline("open", TODAY);
		addBets("open");
		const d = deps(async () => pregenOk());
		await runPregen(d);
		expect(promptData(d).bets).toBeNull();
	});

	it("조회 시점 생성은 마감 전이어도 지금 값을 넣는다", async () => {
		addUser("u");
		setDeadline("u", "2026-12-26");
		addBets("u");
		addCheck("u", TODAY);
		const d = deps(async () => aiBody({ text: "새 칭찬", meme: null }));
		expect(await getCopy(d, "u", TODAY)).toMatchObject({ source: "ai" });
		expect(promptData(d).bets).toEqual(expected);
	});

	it("건 사람이 없으면 넣지 않는다", async () => {
		addUser("u");
		addCheck("u", TODAY);
		const d = deps(async () => aiBody({ text: "새 칭찬", meme: null }));
		await getCopy(d, "u", TODAY);
		expect(promptData(d).bets).toBeNull();
	});
});
