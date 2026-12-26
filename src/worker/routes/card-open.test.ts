import { beforeEach, describe, expect, it } from "vitest";
import { createUser } from "../accounts.ts";
import { createTestD1, type TestD1 } from "../ai/d1-sqlite.test-helper.ts";
import type { AppEnv } from "../env.ts";
import { issueSession } from "../session.ts";
import { handleOpenCard } from "./card-open.ts";
import { handleCards } from "./cards.ts";
import { handleHome } from "./home.ts";

const PROD = "https://neutsaeng.conoz.workers.dev";
const NOW = new Date("2026-12-25T21:00:00+09:00"); // 판정일 12/25

let db: TestD1;

beforeEach(() => {
	db = createTestD1();
});

function env(): AppEnv {
	return { DB: db.d1, APP_ORIGIN: PROD, SESSION_SIGNING_KEY: "test-signing-key" } as unknown as AppEnv;
}

/** 부를 때마다 새 세션이라 다른 브라우저로 로그인한 것과 같다 */
async function newBrowser(userId: string): Promise<string> {
	return (await issueSession(env(), userId, NOW)).map((c) => c.split(";")[0]).join("; ");
}

async function setup() {
	const userId = await createUser(db.d1, "kakao", `k-${crypto.randomUUID()}`, NOW);
	db.sql
		.prepare(
			"INSERT INTO goals (user_id, text, start_date, end_date, bet_deadline_date, created_at, updated_at) VALUES (?, '매일 기타', '2026-12-22', '2026-12-31', '2026-12-26', 0, 0)",
		)
		.run(userId);
	db.sql.prepare("INSERT INTO checks (user_id, judge_date, checked_at, note) VALUES (?, '2026-12-25', 1, NULL)").run(userId);
	const copy = db.sql.prepare(
		"INSERT INTO copies (user_id, judge_date, kind, text, fallback, created_at, source) VALUES (?, ?, ?, '문구', 0, 0, 'ai')",
	);
	copy.run(userId, "2026-12-24", "roast");
	copy.run(userId, "2026-12-25", "praise");
	return userId;
}

async function open(userId: string | null, body: unknown): Promise<Response> {
	const headers: Record<string, string> = userId ? { cookie: await newBrowser(userId) } : {};
	const raw = typeof body === "string" ? body : JSON.stringify(body);
	return handleOpenCard(new Request(`${PROD}/api/cards/open`, { method: "POST", headers, body: raw }), env(), NOW);
}

async function homeOpened(userId: string) {
	const res = await handleHome(new Request(`${PROD}/api/home`, { headers: { cookie: await newBrowser(userId) } }), env(), NOW);
	const home = (await res.json()) as { todayOpened: boolean; yesterday: { opened: boolean } };
	return { today: home.todayOpened, yesterday: home.yesterday.opened };
}

describe("POST /api/cards/open", () => {
	it("로그인 안 했으면 401", async () => {
		expect((await open(null, { judgeDate: "2026-12-25", kind: "praise" })).status).toBe(401);
	});

	it.each([["{oops"], [null], [{}], [{ judgeDate: "12/25", kind: "praise" }], [{ judgeDate: "2026-12-25", kind: "other" }]])(
		"잘못된 요청 %j 는 400",
		async (body) => {
			expect((await open(await setup(), body)).status).toBe(400);
		},
	);

	it("연 카드만 다른 브라우저의 홈에서도 연 카드다", async () => {
		const u = await setup();
		expect(await homeOpened(u)).toEqual({ today: false, yesterday: false });
		expect((await open(u, { judgeDate: "2026-12-25", kind: "praise" })).status).toBe(200);
		expect(await homeOpened(u)).toEqual({ today: true, yesterday: false });
		await open(u, { judgeDate: "2026-12-24", kind: "roast" });
		expect(await homeOpened(u)).toEqual({ today: true, yesterday: true });
	});

	it("받은 카드 목록에도 연 카드로 나온다", async () => {
		const u = await setup();
		await open(u, { judgeDate: "2026-12-24", kind: "roast" });
		const res = await handleCards(new Request(`${PROD}/api/cards`, { headers: { cookie: await newBrowser(u) } }), env(), NOW);
		const { cards } = (await res.json()) as { cards: { judgeDate: string; opened: boolean }[] };
		expect(cards.map((c) => [c.judgeDate, c.opened])).toEqual([
			["2026-12-25", false],
			["2026-12-24", true],
		]);
	});

	it("두 번 열어도, 종류가 다르거나 없는 카드여도 200 이고 다른 카드는 그대로", async () => {
		const u = await setup();
		await open(u, { judgeDate: "2026-12-25", kind: "praise" });
		expect((await open(u, { judgeDate: "2026-12-25", kind: "praise" })).status).toBe(200);
		expect((await open(u, { judgeDate: "2026-12-24", kind: "praise" })).status).toBe(200);
		expect((await open(u, { judgeDate: "2026-12-23", kind: "roast" })).status).toBe(200);
		expect(await homeOpened(u)).toEqual({ today: true, yesterday: false });
	});

	it("다른 사람의 카드는 바꾸지 않는다", async () => {
		const u = await setup();
		const other = await setup();
		await open(u, { judgeDate: "2026-12-25", kind: "praise" });
		expect(await homeOpened(other)).toEqual({ today: false, yesterday: false });
	});
});
