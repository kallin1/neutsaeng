import { beforeEach, describe, expect, it } from "vitest";
import { createUser } from "../accounts.ts";
import { createTestD1, type TestD1 } from "../ai/d1-sqlite.test-helper.ts";
import type { AppEnv } from "../env.ts";
import { issueSession } from "../session.ts";
import { handleHome } from "./home.ts";

const PROD = "https://neutsaeng.conoz.workers.dev";

let db: TestD1;

beforeEach(() => {
	db = createTestD1();
});

function env(): AppEnv {
	return { DB: db.d1, APP_ORIGIN: PROD, SESSION_SIGNING_KEY: "test-signing-key" } as unknown as AppEnv;
}

function get(cookie?: string): Request {
	return new Request(`${PROD}/api/home`, cookie ? { headers: { cookie } } : {});
}

describe("GET /api/home", () => {
	it("로그인 안 했으면 401", async () => {
		expect((await handleHome(get(), env())).status).toBe(401);
	});

	it("탈퇴해 사용자가 없으면 남은 토큰이 있어도 401", async () => {
		const userId = await createUser(db.d1, "kakao", "k-1", new Date());
		const cookie = (await issueSession(env(), userId, new Date())).map((c) => c.split(";")[0]).join("; ");
		db.sql.prepare("DELETE FROM users WHERE id = ?").run(userId);
		expect((await handleHome(get(cookie), env())).status).toBe(401);
	});

	it("계정 정보는 주지 않는다(/api/me)", async () => {
		const userId = await createUser(db.d1, "kakao", "k-2", new Date());
		const cookie = (await issueSession(env(), userId, new Date())).map((c) => c.split(";")[0]).join("; ");
		const body = (await (await handleHome(get(cookie), env())).json()) as Record<string, unknown>;
		expect(body).toMatchObject({ ok: true, goal: null });
		expect(body).not.toHaveProperty("user");
	});
});

describe("GET /api/home 홈 데이터", () => {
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

	async function home(userId: string, now = NOW) {
		const cookie = (await issueSession(env(), userId, now)).map((c) => c.split(";")[0]).join("; ");
		const res = await handleHome(get(cookie), env(), now);
		return (await res.json()) as Record<string, unknown>;
	}

	it("목표·지난 결과·어제 실패와 이미 보여준 돌려까기", async () => {
		const u = await setup();
		judge(u, "2026-12-22", true);
		judge(u, "2026-12-23", false);
		copy(u, "2026-12-23", "roast", "어제는 쉬었대요");
		expect(await home(u)).toMatchObject({
			today: "2026-12-24",
			goal: { text: "매일 기타", startDate: "2026-12-22", joinedDays: 10, editableToday: true },
			todayCheck: null,
			todayCopy: null,
			results: { "2026-12-22": "success", "2026-12-23": "fail" },
			yesterday: {
				judgeDate: "2026-12-23",
				result: "fail",
				copy: { kind: "roast", text: "어제는 쉬었대요", source: "ai" },
				note: null,
			},
		});
	});

	it("오늘 체크와 이미 보여준 칭찬. 어제 성공이면 어제 한 줄 기록, 칭찬을 못 받았으면 copy null", async () => {
		const u = await setup();
		check(u, "2026-12-23", "10분");
		check(u, "2026-12-24", "20분 쳤다");
		copy(u, "2026-12-24", "praise", "기타 장인");
		expect(await home(u)).toMatchObject({
			todayCheck: { judgeDate: "2026-12-24", checkedAt: 1, note: "20분 쳤다" },
			todayCopy: { kind: "praise", text: "기타 장인" },
			// 12/23 은 아직 판정 전이지만 체크했으니 성공
			results: { "2026-12-22": "fail", "2026-12-23": "success" },
			yesterday: { judgeDate: "2026-12-23", result: "success", copy: null, note: "10분" },
		});
	});

	it("어제 실패인데 돌려까기를 아직 안 봤으면 roast 는 null", async () => {
		const u = await setup();
		judge(u, "2026-12-23", false);
		expect((await home(u)).yesterday).toEqual({ judgeDate: "2026-12-23", result: "fail", copy: null, note: null, opened: false });
	});

	it("어제 성공이고 칭찬을 받았으면 어제의 칭찬", async () => {
		const u = await setup();
		check(u, "2026-12-23");
		copy(u, "2026-12-23", "praise", "어제 기타 장인");
		expect((await home(u)).yesterday).toMatchObject({ result: "success", copy: { kind: "praise", text: "어제 기타 장인" }, note: null });
	});

	it("참여 첫날이면 어제가 없다", async () => {
		const u = await setup();
		expect((await home(u, kst("2026-12-22T21:00:00"))).yesterday).toBeNull();
	});

	it("내가 베팅한 친구가 있는지. 나에게 건 베팅은 상관없다", async () => {
		const [u, friend] = [await setup(), await setup()];
		db.sql.prepare("INSERT INTO bets (owner_id, bettor_id, goal_round, pick, created_at, updated_at) VALUES (?, ?, 0, 'success', 1, 1)").run(friend, u);
		expect((await home(u)).hasMyBet).toBe(true);
		expect((await home(friend)).hasMyBet).toBe(false);
	});

	it("베팅 수는 지금 목표에 건 것을 성공, 실패로 나눠 센다", async () => {
		const u = await setup();
		const bet = db.sql.prepare(
			"INSERT INTO bets (owner_id, bettor_id, goal_round, pick, created_at, updated_at) VALUES (?, ?, 0, ?, 1, 1)",
		);
		bet.run(u, await createUser(db.d1, "kakao", "k-bettor-a", NOW), "success");
		bet.run(u, await createUser(db.d1, "kakao", "k-bettor-b", NOW), "fail");
		bet.run(u, await createUser(db.d1, "kakao", "k-bettor-c", NOW), "fail");
		expect((await home(u)).betCounts).toEqual({ success: 1, fail: 2 });
	});

	it("목표가 없으면 베팅 수는 둘 다 0", async () => {
		const u = await createUser(db.d1, "kakao", "k-nogoal", NOW);
		expect(await home(u)).toMatchObject({ goal: null, betCounts: { success: 0, fail: 0 } });
	});

	describe("공유 링크 ID", () => {
		const link = (u: string, id: string) => db.sql.prepare("INSERT INTO share_links (id, user_id, created_at) VALUES (?, ?, 0)").run(id, u);

		it("내 링크 ID를 준다(다른 사람 링크는 읽지 않는다)", async () => {
			const u = await setup();
			const other = await setup();
			link(other, "OtherOtherOtherOther00");
			link(u, "MineMineMineMineMine00");
			expect((await home(u)).shareId).toBe("MineMineMineMineMine00");
		});

		it("목표가 없으면 링크가 남아 있어도 null", async () => {
			const u = await createUser(db.d1, "kakao", "k-nogoal-link", NOW);
			link(u, "MineMineMineMineMine00");
			expect((await home(u)).shareId).toBeNull();
		});
	});

	it("판정일 경계: 12/25 03:59:59 는 아직 12/24, 04:00:00 부터 12/25", async () => {
		const u = await setup();
		expect((await home(u, kst("2026-12-25T03:59:59"))).today).toBe("2026-12-24");
		expect((await home(u, kst("2026-12-25T04:00:00"))).today).toBe("2026-12-25");
	});
});

describe("GET /api/home 저장된 문구 스타일", () => {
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
		const body = (await (await handleHome(get(cookie), env(), now)).json()) as { todayCopy: unknown };
		expect(body.todayCopy).toEqual({ kind: "praise", text: "인정", source: "ai", style: "meme" });
	});
});
