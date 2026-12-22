import { beforeEach, describe, expect, it } from "vitest";
import { createUser } from "../accounts.ts";
import { createTestD1, type TestD1 } from "../ai/d1-sqlite.test-helper.ts";
import type { AppEnv } from "../env.ts";
import { issueSession } from "../session.ts";
import { handleFriends } from "./friends.ts";
import { handleReveal, REVEAL_MAX_USERS } from "./reveals.ts";
import { createShareLinkStmt } from "./share.ts";

const PROD = "https://neutsaeng.conoz.workers.dev";
const AT = new Date("2026-12-24T21:00:00+09:00");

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

async function userWithGoal(name: string): Promise<string> {
	const userId = await user(name);
	db.sql
		.prepare(
			"INSERT INTO goals (user_id, text, start_date, end_date, bet_deadline_date, created_at, updated_at) VALUES (?, '하루 30분 운동', '2026-12-22', '2026-12-31', '2026-12-26', 0, 0)",
		)
		.run(userId);
	await createShareLinkStmt(db.d1, userId, AT.getTime()).run();
	return userId;
}

function opened(viewerId: string, ownerId: string) {
	db.sql.prepare("INSERT INTO views (viewer_id, owner_id, first_viewed_at) VALUES (?, ?, 0)").run(viewerId, ownerId);
}

function bet(bettorId: string, ownerId: string) {
	db.sql
		.prepare("INSERT INTO bets (owner_id, bettor_id, goal_round, pick, created_at, updated_at) VALUES (?, ?, 0, 'success', 0, 0)")
		.run(ownerId, bettorId);
}

async function cookieOf(userId: string): Promise<string> {
	return (await issueSession(env(), userId, AT)).map((c) => c.split(";")[0]).join("; ");
}

async function reveal(userId: string | undefined, body: unknown) {
	const headers: Record<string, string> = { "content-type": "application/json" };
	if (userId) headers.cookie = await cookieOf(userId);
	const res = await handleReveal(new Request(`${PROD}/api/reveals`, { method: "POST", headers, body: JSON.stringify(body) }), env(), AT);
	return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

async function friendsOf(userId: string) {
	const res = await handleFriends(new Request(`${PROD}/api/friends`, { headers: { cookie: await cookieOf(userId) } }), env(), AT);
	return ((await res.json()) as { friends: Record<string, unknown>[] }).friends;
}

const revealRows = () => db.sql.prepare("SELECT owner_id, viewer_id, revealed_at FROM reveals").all();

describe("POST /api/reveals", () => {
	it("내가 링크를 연 사람에게 허용하면 그 사람 목록에 내 목표가 보이고, 내 목록에서는 내 목표를 볼 수 있는 사람이 된다", async () => {
		const me = await userWithGoal("나");
		const minji = await userWithGoal("민지");
		opened(me, minji);
		expect(await friendsOf(minji)).toEqual([]);

		expect(await reveal(me, { userIds: [minji] })).toEqual({ status: 200, body: { ok: true, revealed: 1 } });
		expect(revealRows()).toEqual([{ owner_id: me, viewer_id: minji, revealed_at: AT.getTime() }]);
		// 민지 쪽에서 나는 민지 링크를 연 사람이라 canSeeMyGoal 도 참이다.
		expect(await friendsOf(minji)).toMatchObject([{ userId: me, visible: { goal: { text: "하루 30분 운동" } }, canSeeMyGoal: true }]);
		expect(await friendsOf(me)).toMatchObject([{ userId: minji, canSeeMyGoal: true }]);
	});

	it("내가 베팅한 사람과 나에게 공개한 사람에게도 허용할 수 있다", async () => {
		const me = await userWithGoal("나");
		const betOn = await userWithGoal("가람");
		const revealer = await userWithGoal("나래");
		bet(me, betOn);
		db.sql.prepare("INSERT INTO reveals (owner_id, viewer_id, revealed_at) VALUES (?, ?, 0)").run(revealer, me);
		expect((await reveal(me, { userIds: [betOn, revealer] })).body).toEqual({ ok: true, revealed: 2 });
	});

	it("내가 목표를 볼 수 없는 사람과 없는 ID 는 조용히 넘긴다", async () => {
		const me = await userWithGoal("나");
		const stranger = await userWithGoal("가람");
		expect(await reveal(me, { userIds: [stranger, "no-such-user", me] })).toEqual({ status: 200, body: { ok: true, revealed: 0 } });
		expect(revealRows()).toEqual([]);
	});

	it("이미 내 목표를 볼 수 있는 사람은 건너뛴다", async () => {
		const me = await userWithGoal("나");
		const [viewer, bettor, already] = [await userWithGoal("가람"), await userWithGoal("나래"), await userWithGoal("다솜")];
		for (const other of [viewer, bettor, already]) opened(me, other);
		opened(viewer, me);
		// 링크를 연 기록이 없어도 나에게 베팅한 사람은 내 목표를 볼 수 있다.
		bet(bettor, me);
		await reveal(me, { userIds: [already] });
		expect((await reveal(me, { userIds: [viewer, bettor, already, already] })).body).toEqual({ ok: true, revealed: 0 });
		expect(revealRows()).toHaveLength(1);
	});

	it("내 목표가 없으면 404", async () => {
		const me = await user("나");
		const minji = await userWithGoal("민지");
		opened(me, minji);
		expect(await reveal(me, { userIds: [minji] })).toEqual({ status: 404, body: { ok: false, error: "no_goal" } });
		expect(revealRows()).toEqual([]);
	});

	it(`개수(1~${REVEAL_MAX_USERS})나 형식이 틀리면 400, 로그인 안 했으면 401`, async () => {
		const me = await userWithGoal("나");
		for (const body of [{ userIds: [] }, { userIds: Array(REVEAL_MAX_USERS + 1).fill("a") }, { userIds: [1] }, { userIds: [""] }, { userIds: "a" }, {}]) {
			expect((await reveal(me, body)).status).toBe(400);
		}
		expect((await reveal(undefined, { userIds: ["a"] })).status).toBe(401);
	});

	it("어느 한쪽이 탈퇴하면 기록이 지워진다", async () => {
		const me = await userWithGoal("나");
		const [a, b] = [await userWithGoal("가람"), await userWithGoal("나래")];
		opened(me, a);
		opened(me, b);
		await reveal(me, { userIds: [a, b] });
		db.sql.prepare("DELETE FROM users WHERE id = ?").run(a);
		expect(revealRows()).toMatchObject([{ viewer_id: b }]);
		db.sql.prepare("DELETE FROM users WHERE id = ?").run(me);
		expect(revealRows()).toEqual([]);
	});
});
