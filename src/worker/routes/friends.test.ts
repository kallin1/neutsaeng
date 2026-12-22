import { beforeEach, describe, expect, it } from "vitest";
import { createUser } from "../accounts.ts";
import { createTestD1, type TestD1 } from "../ai/d1-sqlite.test-helper.ts";
import type { AppEnv } from "../env.ts";
import { issueSession } from "../session.ts";
import { FRIENDS_LIMIT, handleFriends } from "./friends.ts";
import { createShareLinkStmt } from "./share.ts";

const PROD = "https://neutsaeng.conoz.workers.dev";
const kst = (s: string) => new Date(`${s}+09:00`);
const AT = kst("2026-12-24T21:00:00");

let db: TestD1;

beforeEach(() => {
	db = createTestD1();
});

function env(): AppEnv {
	return {
		DB: db.d1,
		APP_ORIGIN: PROD,
		DEV_MODE: "0",
		SESSION_SIGNING_KEY: "test-signing-key",
	} as unknown as AppEnv;
}

async function user(name: string): Promise<string> {
	const userId = await createUser(db.d1, "kakao", `k-${crypto.randomUUID()}`, AT);
	db.sql.prepare("UPDATE users SET display_name = ? WHERE id = ?").run(name, userId);
	return userId;
}

async function userWithGoal(name: string, text = "하루 30분 운동"): Promise<string> {
	const userId = await user(name);
	db.sql
		.prepare(
			"INSERT INTO goals (user_id, text, start_date, end_date, bet_deadline_date, created_at, updated_at) VALUES (?, ?, '2026-12-22', '2026-12-31', '2026-12-26', 0, 0)",
		)
		.run(userId, text);
	await createShareLinkStmt(db.d1, userId, AT.getTime()).run();
	return userId;
}

const shareIdOf = (userId: string) => (db.sql.prepare("SELECT id FROM share_links WHERE user_id = ?").get(userId) as { id: string }).id;

function opened(viewerId: string, ownerId: string, at = 0) {
	db.sql.prepare("INSERT INTO views (viewer_id, owner_id, first_viewed_at) VALUES (?, ?, ?)").run(viewerId, ownerId, at);
}

function bet(bettorId: string | null, ownerId: string, pick: "success" | "fail", at = 0, goalRound = 0) {
	db.sql
		.prepare("INSERT INTO bets (owner_id, bettor_id, goal_round, pick, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
		.run(ownerId, bettorId, goalRound, pick, at, at);
}

function revealed(ownerId: string, viewerId: string, at = 0) {
	db.sql.prepare("INSERT INTO reveals (owner_id, viewer_id, revealed_at) VALUES (?, ?, ?)").run(ownerId, viewerId, at);
}

const editGoal = (userId: string) => db.sql.prepare("UPDATE goals SET edited_at = 1 WHERE user_id = ?").run(userId);

async function friends(userId: string | undefined) {
	const headers: Record<string, string> = {};
	if (userId) headers.cookie = (await issueSession(env(), userId, AT)).map((c) => c.split(";")[0]).join("; ");
	const res = await handleFriends(new Request(`${PROD}/api/friends`, { headers }), env(), AT);
	return { status: res.status, body: (await res.json()) as { ok: boolean; today?: string; friends?: Record<string, unknown>[] } };
}

const list = async (userId: string) => (await friends(userId)).body.friends ?? [];
const names = async (userId: string) => (await list(userId)).map((f) => f.displayName);

describe("GET /api/friends", () => {
	it("내가 링크를 연 사람은 목표 현황과 내 베팅이 보인다", async () => {
		const me = await userWithGoal("나");
		const minji = await userWithGoal("민지", "책 20쪽 읽기");
		opened(me, minji);
		bet(me, minji, "fail");
		db.sql.prepare("INSERT INTO judgments (user_id, judge_date, success) VALUES (?, '2026-12-22', 1)").run(minji);
		db.sql.prepare("INSERT INTO checks (user_id, judge_date, checked_at, note) VALUES (?, '2026-12-24', 1, '비밀 기록')").run(minji);

		expect(await friends(me)).toEqual({
			status: 200,
			body: {
				ok: true,
				today: "2026-12-24",
				friends: [
					{
						userId: minji,
						displayName: "민지",
						visible: {
							shareId: shareIdOf(minji),
							goal: { text: "책 20쪽 읽기", startDate: "2026-12-22", endDate: "2026-12-31" },
							results: { "2026-12-22": "success", "2026-12-23": "fail" },
							todayDone: true,
							myBet: "fail",
						},
						theirBet: null,
						canSeeMyGoal: false,
					},
				],
			},
		});
	});

	it("나에게 베팅만 한 사람은 목표가 있어도 보이지 않고, 링크를 연 기록이 없어도 내 목표를 볼 수 있는 사람이다", async () => {
		const me = await userWithGoal("나");
		const withGoal = await userWithGoal("가람");
		const noGoal = await user("나래");
		bet(withGoal, me, "success", 2);
		bet(noGoal, me, "fail", 1);
		expect(await list(me)).toEqual([
			{ userId: withGoal, displayName: "가람", visible: null, theirBet: "success", canSeeMyGoal: true },
			{ userId: noGoal, displayName: "나래", visible: null, theirBet: "fail", canSeeMyGoal: true },
		]);
	});

	it("내가 베팅했으면 링크를 연 기록이 없어도 목표가 보인다", async () => {
		const me = await user("나");
		const minji = await userWithGoal("민지");
		bet(me, minji, "success");
		expect(await list(me)).toMatchObject([{ displayName: "민지", visible: { shareId: shareIdOf(minji), myBet: "success" } }]);
	});

	it("나에게 공개한 사람은 링크 없이도 목표가 보이고, 내가 공개한 사람은 내 목표를 볼 수 있다", async () => {
		const me = await userWithGoal("나");
		const a = await userWithGoal("가람");
		const b = await userWithGoal("나래");
		revealed(a, me, 2);
		opened(me, b, 1);
		revealed(me, b, 1);
		expect(await list(me)).toMatchObject([
			{ userId: a, visible: { shareId: shareIdOf(a) }, canSeeMyGoal: false },
			{ userId: b, visible: { shareId: shareIdOf(b) }, canSeeMyGoal: true },
		]);
	});

	it("양쪽으로 이어진 사람은 한 번만, 관계 표시는 모두", async () => {
		const me = await userWithGoal("나");
		const a = await userWithGoal("가람");
		opened(me, a);
		opened(a, me);
		bet(me, a, "success");
		bet(a, me, "fail");
		expect(await list(me)).toMatchObject([
			{ userId: a, visible: { myBet: "success" }, theirBet: "fail", canSeeMyGoal: true },
		]);
	});

	it("내 링크를 보기만 한 사람과 탈퇴한 사람이 건 베팅은 나오지 않는다", async () => {
		const me = await userWithGoal("나");
		opened(await userWithGoal("가람"), me);
		bet(null, me, "fail");
		expect(await list(me)).toEqual([]);
	});

	it("목표 회차가 바뀌면 고치기 전 목표에 건 베팅은 표시하지 않는다", async () => {
		const me = await userWithGoal("나");
		const a = await userWithGoal("가람");
		bet(me, a, "success");
		bet(a, me, "fail");
		editGoal(a);
		expect(await list(me)).toMatchObject([{ visible: { myBet: null }, theirBet: "fail" }]);
		editGoal(me);
		expect(await list(me)).toMatchObject([{ visible: { myBet: null }, theirBet: null }]);
	});

	it("링크 열기·베팅 양방향 중 가장 최근 순", async () => {
		const me = await userWithGoal("나");
		const [a, b, c] = [await userWithGoal("가람"), await userWithGoal("나래"), await user("다솜")];
		opened(me, a, 1);
		opened(a, me, 6);
		opened(me, b, 3);
		bet(me, b, "success", 4);
		bet(c, me, "fail", 5);
		expect(await names(me)).toEqual(["가람", "다솜", "나래"]);
	});

	it(`${FRIENDS_LIMIT}명까지만`, async () => {
		const me = await user("나");
		for (let i = 0; i <= FRIENDS_LIMIT; i++) opened(me, await userWithGoal(`사람${i}`), i);
		const all = await names(me);
		expect(all).toHaveLength(FRIENDS_LIMIT);
		expect(all[0]).toBe(`사람${FRIENDS_LIMIT}`);
	});

	it("아무도 없으면 빈 목록, 로그인 안 했으면 401", async () => {
		expect((await friends(await user("나"))).body).toEqual({ ok: true, today: "2026-12-24", friends: [] });
		expect((await friends(undefined)).status).toBe(401);
	});
});
