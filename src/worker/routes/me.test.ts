import { beforeEach, describe, expect, it } from "vitest";
import { createUser } from "../accounts.ts";
import { createTestD1, type TestD1 } from "../ai/d1-sqlite.test-helper.ts";
import type { AppEnv } from "../env.ts";
import { issueSession } from "../session.ts";
import { handleMe, handleUpdateMe } from "./me.ts";

const PROD = "https://neutsaeng.conoz.workers.dev";
const LOCAL = "http://localhost:5173";

let db: TestD1;

beforeEach(() => {
	db = createTestD1();
});

function env(origin = PROD): AppEnv {
	return { DB: db.d1, APP_ORIGIN: origin, DEV_MODE: origin === LOCAL ? "1" : "0", SESSION_SIGNING_KEY: "test-signing-key" } as unknown as AppEnv;
}

async function sessionCookie(userId: string, origin = PROD): Promise<string> {
	return (await issueSession(env(origin), userId, new Date())).map((c) => c.split(";")[0]).join("; ");
}

function get(cookie?: string): Request {
	return new Request(`${PROD}/api/me`, cookie ? { headers: { cookie } } : {});
}

describe("GET /api/me", () => {
	it("로그인한 사용자의 표시 이름과 제공자", async () => {
		const userId = await createUser(db.d1, "google", "g-1", new Date());
		const res = await handleMe(get(await sessionCookie(userId)), env());
		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({ ok: true, user: { displayName: "참여자", provider: "google" }, goal: null });
	});

	it("로그인 안 했으면 401", async () => {
		expect((await handleMe(get(), env())).status).toBe(401);
	});

	it("탈퇴해 사용자가 없으면 남은 토큰이 있어도 401", async () => {
		const userId = await createUser(db.d1, "kakao", "k-1", new Date());
		const cookie = await sessionCookie(userId);
		db.sql.prepare("DELETE FROM users WHERE id = ?").run(userId);
		expect((await handleMe(get(cookie), env())).status).toBe(401);
	});

	it("로컬에서 세션이 없으면 개발용 사용자(아직 DB 에 없어도)", async () => {
		const res = await handleMe(get(), env(LOCAL));
		expect(await res.json()).toMatchObject({ ok: true, user: { displayName: "개발", provider: null }, goal: null });
	});
});

describe("GET /api/me 홈 데이터", () => {
	const kst = (s: string) => new Date(`${s}+09:00`);
	const NOW = kst("2026-12-24T21:00:00"); // 판정일 12/24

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

	async function me(userId: string, now = NOW) {
		const cookie = (await issueSession(env(), userId, now)).map((c) => c.split(";")[0]).join("; ");
		const res = await handleMe(get(cookie), env(), now);
		return (await res.json()) as Record<string, unknown>;
	}

	it("목표·지난 결과·어제 실패와 이미 보여준 돌려까기", async () => {
		const u = await setup();
		judge(u, "2026-12-22", true);
		judge(u, "2026-12-23", false);
		copy(u, "2026-12-23", "roast", "어제는 쉬었대요");
		expect(await me(u)).toMatchObject({
			today: "2026-12-24",
			goal: { text: "매일 기타", startDate: "2026-12-22", joinedDays: 10, editableToday: true },
			todayCheck: null,
			todayCopy: null,
			results: { "2026-12-22": "success", "2026-12-23": "fail" },
			yesterdayFail: { judgeDate: "2026-12-23", roast: { kind: "roast", text: "어제는 쉬었대요", source: "ai" } },
		});
	});

	it("오늘 체크와 이미 보여준 칭찬. 어제 성공이면 yesterdayFail 은 null", async () => {
		const u = await setup();
		check(u, "2026-12-23");
		check(u, "2026-12-24", "20분 쳤다");
		copy(u, "2026-12-24", "praise", "기타 장인");
		expect(await me(u)).toMatchObject({
			todayCheck: { judgeDate: "2026-12-24", checkedAt: 1, note: "20분 쳤다" },
			todayCopy: { kind: "praise", text: "기타 장인" },
			// 12/23 은 아직 판정 전이지만 체크했으니 성공
			results: { "2026-12-22": "fail", "2026-12-23": "success" },
			yesterdayFail: null,
		});
	});

	it("어제 실패인데 돌려까기를 아직 안 봤으면 roast 는 null", async () => {
		const u = await setup();
		judge(u, "2026-12-23", false);
		expect((await me(u)).yesterdayFail).toEqual({ judgeDate: "2026-12-23", roast: null });
	});

	it("가입일은 가입 시각의 판정일(새벽 4시 전이면 전날)", async () => {
		const u = await createUser(db.d1, "google", "g-joined", kst("2026-12-24T03:59:59"));
		expect((await me(u)).user).toEqual({ displayName: "참여자", provider: "google", joinedDate: "2026-12-23" });
	});

	it("친구 수는 친구 목록 기준, 베팅 수는 지금 목표에 건 것", async () => {
		const u = await setup();
		const a = await createUser(db.d1, "kakao", "k-friend-a", NOW);
		const b = await createUser(db.d1, "kakao", "k-friend-b", NOW);
		const c = await createUser(db.d1, "kakao", "k-friend-c", NOW);
		const view = db.sql.prepare("INSERT INTO views (viewer_id, owner_id, first_viewed_at) VALUES (?, ?, 1)");
		// a 는 내 링크를 열기만 했다(친구 목록에 안 나온다), b 는 내게 걸었다, 나는 c 의 링크를 열었다.
		view.run(a, u);
		view.run(b, u);
		view.run(u, c);
		db.sql
			.prepare("INSERT INTO bets (owner_id, bettor_id, goal_round, pick, created_at, updated_at) VALUES (?, ?, 0, 'success', 1, 1)")
			.run(u, b);
		expect(await me(u)).toMatchObject({ friendCount: 2, betCount: 1 });
	});

	it("목표가 없어도 친구 수는 센다", async () => {
		const u = await createUser(db.d1, "kakao", "k-nogoal", NOW);
		const c = await createUser(db.d1, "kakao", "k-owner", NOW);
		db.sql.prepare("INSERT INTO views (viewer_id, owner_id, first_viewed_at) VALUES (?, ?, 1)").run(u, c);
		expect(await me(u)).toMatchObject({ goal: null, friendCount: 1, betCount: 0 });
	});

	it("판정일 경계: 12/25 03:59:59 는 아직 12/24, 04:00:00 부터 12/25", async () => {
		const u = await setup();
		expect((await me(u, kst("2026-12-25T03:59:59"))).today).toBe("2026-12-24");
		expect((await me(u, kst("2026-12-25T04:00:00"))).today).toBe("2026-12-25");
	});
});

describe("PATCH /api/me", () => {
	async function patch(body: unknown, userId?: string) {
		const headers: Record<string, string> = userId ? { cookie: await sessionCookie(userId) } : {};
		const req = new Request(`${PROD}/api/me`, {
			method: "PATCH",
			headers,
			body: typeof body === "string" ? body : JSON.stringify(body),
		});
		const res = await handleUpdateMe(req, env());
		return { status: res.status, body: (await res.json()) as Record<string, unknown> };
	}
	const nameOf = (id: string) => (db.sql.prepare("SELECT display_name FROM users WHERE id = ?").get(id) as { display_name: string }).display_name;

	it("앞뒤 공백을 빼고 안쪽 공백은 하나로 줄여 저장한다", async () => {
		const u = await createUser(db.d1, "kakao", "k-n1", new Date());
		expect(await patch({ displayName: "  김   지훈 " }, u)).toEqual({ status: 200, body: { ok: true, user: { displayName: "김 지훈" } } });
		expect(nameOf(u)).toBe("김 지훈");
	});

	it("10자까지(이모지도 1자). 비었거나 넘거나 문자열이 아니면 bad_name", async () => {
		const u = await createUser(db.d1, "kakao", "k-n2", new Date());
		expect((await patch({ displayName: "🙂".repeat(10) }, u)).status).toBe(200);
		for (const body of [{ displayName: "가".repeat(11) }, { displayName: "   " }, { displayName: 3 }, {}, "{", { displayName: "줄\n바꿈" }]) {
			expect((await patch(body, u)).body, JSON.stringify(body)).toEqual({ ok: false, error: "bad_name" });
		}
		expect(nameOf(u)).toBe("🙂".repeat(10));
	});

	it("욕이 들어간 이름은 blocked_name", async () => {
		const u = await createUser(db.d1, "kakao", "k-n3", new Date());
		expect(await patch({ displayName: "지랄하네" }, u)).toEqual({ status: 400, body: { ok: false, error: "blocked_name" } });
		expect(nameOf(u)).toBe("참여자");
	});

	it("로그인 안 했거나 탈퇴한 뒤 남은 토큰이면 401", async () => {
		expect((await patch({ displayName: "지훈" })).status).toBe(401);
		const u = await createUser(db.d1, "kakao", "k-n4", new Date());
		const cookie = await sessionCookie(u);
		db.sql.prepare("DELETE FROM users WHERE id = ?").run(u);
		const res = await handleUpdateMe(
			new Request(`${PROD}/api/me`, { method: "PATCH", headers: { cookie }, body: JSON.stringify({ displayName: "지훈" }) }),
			env(),
		);
		expect(res.status).toBe(401);
	});
});

describe("GET /api/me 저장된 문구 스타일", () => {
	it("오늘 칭찬의 스타일(note·meme)도 함께 준다", async () => {
		const now = new Date("2026-12-24T21:00:00+09:00");
		const u = await createUser(db.d1, "kakao", "k-style", now);
		db.sql
			.prepare("INSERT INTO goals (user_id, text, start_date, end_date, created_at, updated_at) VALUES (?, '매일 기타', '2026-12-22', '2026-12-31', 0, 0)")
			.run(u);
		db.sql.prepare("INSERT INTO checks (user_id, judge_date, checked_at, note) VALUES (?, '2026-12-24', 1, '20분')").run(u);
		db.sql
			.prepare("INSERT INTO copies (user_id, judge_date, kind, text, fallback, created_at, source, style) VALUES (?, '2026-12-24', 'praise', '인정', 0, 0, 'ai', 'meme')")
			.run(u);
		const cookie = (await issueSession(env(), u, now)).map((c) => c.split(";")[0]).join("; ");
		const body = (await (await handleMe(get(cookie), env(), now)).json()) as { todayCopy: unknown };
		expect(body.todayCopy).toEqual({ kind: "praise", text: "인정", source: "ai", style: "meme" });
	});
});
