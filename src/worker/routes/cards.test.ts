import { beforeEach, describe, expect, it } from "vitest";
import { createUser } from "../accounts.ts";
import { createTestD1, type TestD1 } from "../ai/d1-sqlite.test-helper.ts";
import type { AppEnv } from "../env.ts";
import { issueSession } from "../session.ts";
import { handleCards } from "./cards.ts";

const PROD = "https://neutsaeng.conoz.workers.dev";
const kst = (s: string) => new Date(`${s}+09:00`);
const NOW = kst("2026-12-25T21:00:00"); // 판정일 12/25

let db: TestD1;

beforeEach(() => {
	db = createTestD1();
});

function env(): AppEnv {
	return { DB: db.d1, APP_ORIGIN: PROD, SESSION_SIGNING_KEY: "test-signing-key" } as unknown as AppEnv;
}

async function cookieOf(userId: string, now = NOW): Promise<string> {
	return (await issueSession(env(), userId, now)).map((c) => c.split(";")[0]).join("; ");
}

async function cards(userId: string, now = NOW) {
	const res = await handleCards(new Request(`${PROD}/api/cards`, { headers: { cookie: await cookieOf(userId, now) } }), env(), now);
	return (await res.json()) as Record<string, unknown>;
}

async function setup() {
	const userId = await createUser(db.d1, "kakao", `k-${crypto.randomUUID()}`, NOW);
	db.sql
		.prepare(
			"INSERT INTO goals (user_id, text, start_date, end_date, bet_deadline_date, created_at, updated_at) VALUES (?, '매일 기타', '2026-12-22', '2026-12-31', '2026-12-26', 0, 0)",
		)
		.run(userId);
	return userId;
}
const check = (u: string, d: string, note: string | null = null) =>
	db.sql.prepare("INSERT INTO checks (user_id, judge_date, checked_at, note) VALUES (?, ?, 1, ?)").run(u, d, note);
const judge = (u: string, d: string, ok: boolean) =>
	db.sql.prepare("INSERT INTO judgments (user_id, judge_date, success) VALUES (?, ?, ?)").run(u, d, ok ? 1 : 0);
const copy = (u: string, d: string, kind: string, text: string) =>
	db.sql
		.prepare("INSERT INTO copies (user_id, judge_date, kind, text, fallback, created_at, source) VALUES (?, ?, ?, ?, 0, 0, 'ai')")
		.run(u, d, kind, text);

describe("GET /api/cards", () => {
	it("로그인 안 했으면 401", async () => {
		expect((await handleCards(new Request(`${PROD}/api/cards`), env(), NOW)).status).toBe(401);
	});

	it("탈퇴해 사용자가 없으면 남은 토큰이 있어도 401", async () => {
		const u = await setup();
		const cookie = await cookieOf(u);
		db.sql.prepare("DELETE FROM users WHERE id = ?").run(u);
		const res = await handleCards(new Request(`${PROD}/api/cards`, { headers: { cookie } }), env(), NOW);
		expect(res.status).toBe(401);
	});

	it("목표가 없으면 빈 목록", async () => {
		const u = await createUser(db.d1, "kakao", "k-nogoal", NOW);
		expect(await cards(u)).toEqual({ ok: true, today: "2026-12-25", startDate: null, goalText: null, cards: [], pendingRoast: null });
	});

	it("받은 카드만 최근 판정일부터, 칭찬이면 그날 한 줄 기록", async () => {
		const u = await setup();
		check(u, "2026-12-22", "첫날");
		copy(u, "2026-12-22", "praise", "첫날 칭찬");
		// 12/23 은 실패했지만 돌려까기를 받지 않아 카드가 없다.
		judge(u, "2026-12-23", false);
		judge(u, "2026-12-24", false);
		copy(u, "2026-12-24", "roast", "어제는 쉬었대요");
		check(u, "2026-12-25");
		copy(u, "2026-12-25", "praise", "오늘 칭찬");
		expect(await cards(u)).toEqual({
			ok: true,
			today: "2026-12-25",
			startDate: "2026-12-22",
			goalText: "매일 기타",
			cards: [
				{ judgeDate: "2026-12-25", copy: { kind: "praise", text: "오늘 칭찬", source: "ai" }, note: null, opened: false },
				{ judgeDate: "2026-12-24", copy: { kind: "roast", text: "어제는 쉬었대요", source: "ai" }, note: null, opened: false },
				{ judgeDate: "2026-12-22", copy: { kind: "praise", text: "첫날 칭찬", source: "ai" }, note: "첫날", opened: false },
			],
			pendingRoast: null,
		});
	});

	it("어제 실패했는데 돌려까기가 없으면 pendingRoast", async () => {
		const u = await setup();
		judge(u, "2026-12-24", false);
		expect(await cards(u)).toMatchObject({ cards: [], pendingRoast: "2026-12-24" });
	});

	it("판정 cron 전이라도 어제 체크가 없으면 실패로 본다", async () => {
		const u = await setup();
		expect((await cards(u, kst("2026-12-26T04:01:00"))).pendingRoast).toBe("2026-12-25");
	});

	it("어제 성공이면 pendingRoast 는 null", async () => {
		const u = await setup();
		check(u, "2026-12-24");
		expect((await cards(u)).pendingRoast).toBeNull();
	});

	it("목표를 고치기 전에 받은 카드도 주고, 고치기 전날의 실패는 pendingRoast 로 주지 않는다", async () => {
		const u = await setup();
		check(u, "2026-12-23", "전 목표");
		copy(u, "2026-12-23", "praise", "전 목표 칭찬");
		judge(u, "2026-12-24", false);
		db.sql.prepare("UPDATE goals SET start_date = '2026-12-25', edited_at = 1 WHERE user_id = ?").run(u);
		expect(await cards(u)).toMatchObject({ startDate: "2026-12-25", cards: [{ judgeDate: "2026-12-23", note: "전 목표" }], pendingRoast: null });
		expect((await cards(u, kst("2026-12-26T04:00:00"))).pendingRoast).toBe("2026-12-25");
	});

	it("다른 사람의 카드는 주지 않는다", async () => {
		const u = await setup();
		const other = await setup();
		copy(other, "2026-12-24", "roast", "남의 돌려까기");
		expect((await cards(u)).cards).toEqual([]);
	});

	it("판정일 경계: 12/26 03:59:59 는 아직 12/25, 04:00:00 부터 12/26", async () => {
		const u = await setup();
		expect((await cards(u, kst("2026-12-26T03:59:59"))).today).toBe("2026-12-25");
		expect((await cards(u, kst("2026-12-26T04:00:00"))).today).toBe("2026-12-26");
	});
});
