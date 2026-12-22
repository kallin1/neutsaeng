import { beforeEach, describe, expect, it } from "vitest";
import { createUser } from "../accounts.ts";
import { createTestD1, type TestD1 } from "../ai/d1-sqlite.test-helper.ts";
import type { AppEnv } from "../env.ts";
import { issueSession } from "../session.ts";
import { BETS_ON_ME_LIMIT, handleBetsOnMe, handlePlaceBet } from "./bets.ts";
import { createShareLinkStmt } from "./share.ts";

const PROD = "https://neutsaeng.conoz.workers.dev";
const kst = (s: string) => new Date(`${s}+09:00`);
// 판정일 12/24. 12/22 등록이면 참여 10일, 베팅 마감일 12/26.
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

async function user(name = "가람"): Promise<string> {
	const userId = await createUser(db.d1, "kakao", `k-${crypto.randomUUID()}`, AT);
	db.sql.prepare("UPDATE users SET display_name = ? WHERE id = ?").run(name, userId);
	return userId;
}

async function owner(name = "민지", betDeadlineDate: string | null = "2026-12-26") {
	const userId = await user(name);
	db.sql
		.prepare(
			"INSERT INTO goals (user_id, text, start_date, end_date, bet_deadline_date, created_at, updated_at) VALUES (?, '하루 30분 운동', '2026-12-22', '2026-12-31', ?, 0, 0)",
		)
		.run(userId, betDeadlineDate);
	await createShareLinkStmt(db.d1, userId, AT.getTime()).run();
	const { id } = db.sql.prepare("SELECT id FROM share_links WHERE user_id = ?").get(userId) as { id: string };
	return { userId, shareId: id };
}

async function cookieOf(userId: string, now = AT): Promise<string> {
	return (await issueSession(env(), userId, now)).map((c) => c.split(";")[0]).join("; ");
}

async function place(bettorId: string | undefined, body: unknown, now = AT) {
	const headers: Record<string, string> = { "content-type": "application/json" };
	if (bettorId) headers.cookie = await cookieOf(bettorId, now);
	const res = await handlePlaceBet(new Request(`${PROD}/api/bets`, { method: "POST", headers, body: JSON.stringify(body) }), env(), now);
	return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

async function mine(userId: string | undefined) {
	const headers: Record<string, string> = {};
	if (userId) headers.cookie = await cookieOf(userId);
	const res = await handleBetsOnMe(new Request(`${PROD}/api/bets/mine`, { headers }), env(), AT);
	return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

const betRows = () => db.sql.prepare("SELECT owner_id, bettor_id, goal_round, pick, created_at, updated_at FROM bets").all();
const editGoal = (userId: string) => db.sql.prepare("UPDATE goals SET text = '하루 1시간 운동', edited_at = 1 WHERE user_id = ?").run(userId);

describe("POST /api/bets", () => {
	it("응답의 베팅 수는 저장한 뒤 지금 목표에 건 다른 사람 베팅까지 센다", async () => {
		const o = await owner();
		const [a, b, c] = [await user(), await user(), await user()];
		await place(a, { shareId: o.shareId, pick: "success" });
		await place(b, { shareId: o.shareId, pick: "success" });
		expect((await place(c, { shareId: o.shareId, pick: "fail" })).body.betCounts).toEqual({ success: 2, fail: 1 });
		expect((await place(c, { shareId: o.shareId, pick: "success" })).body.betCounts).toEqual({ success: 3, fail: 0 });
		editGoal(o.userId);
		expect((await place(a, { shareId: o.shareId, pick: "fail" })).body.betCounts).toEqual({ success: 0, fail: 1 });
	});

	it("남의 목표에 걸면 지금 목표 회차로 남긴다", async () => {
		const o = await owner();
		const bettor = await user();
		expect(await place(bettor, { shareId: o.shareId, pick: "fail" })).toEqual({
			status: 200,
			body: { ok: true, bet: { pick: "fail", updatedAt: AT.getTime() }, betCounts: { success: 0, fail: 1 } },
		});
		expect(betRows()).toEqual([
			{ owner_id: o.userId, bettor_id: bettor, goal_round: 0, pick: "fail", created_at: AT.getTime(), updated_at: AT.getTime() },
		]);
	});

	it("마감 전에는 바꾸고 처음 건 시각은 그대로, 마감 뒤에는 바꾸기도 403", async () => {
		const o = await owner();
		const bettor = await user();
		const later = kst("2026-12-26T10:00:00");
		await place(bettor, { shareId: o.shareId, pick: "success" });
		expect(await place(bettor, { shareId: o.shareId, pick: "fail" }, later)).toEqual({
			status: 200,
			body: { ok: true, bet: { pick: "fail", updatedAt: later.getTime() }, betCounts: { success: 0, fail: 1 } },
		});
		expect(await place(bettor, { shareId: o.shareId, pick: "success" }, kst("2026-12-27T04:00:00"))).toEqual({
			status: 403,
			body: { ok: false, error: "bet_closed" },
		});
		expect(betRows()).toMatchObject([{ goal_round: 0, pick: "fail", created_at: AT.getTime(), updated_at: later.getTime() }]);
	});

	it("목표가 바뀌면 바뀐 목표에 새로 걸고, 이전 목표에 건 베팅은 그대로 남는다", async () => {
		const o = await owner();
		const bettor = await user();
		await place(bettor, { shareId: o.shareId, pick: "success" });
		editGoal(o.userId);
		const later = kst("2026-12-25T10:00:00");
		await place(bettor, { shareId: o.shareId, pick: "fail" }, later);
		await place(bettor, { shareId: o.shareId, pick: "success" }, later);
		expect(betRows()).toMatchObject([
			{ goal_round: 0, pick: "success", updated_at: AT.getTime() },
			{ goal_round: 1, pick: "success", created_at: later.getTime() },
		]);
	});

	it("베팅 마감일 판정 시각(다음 날 새벽 4시) 전까지만 받는다", async () => {
		const o = await owner();
		const a = await user("가람");
		const b = await user("나래");
		expect((await place(a, { shareId: o.shareId, pick: "success" }, kst("2026-12-27T03:59:59"))).status).toBe(200);
		expect(await place(b, { shareId: o.shareId, pick: "success" }, kst("2026-12-27T04:00:00"))).toEqual({
			status: 403,
			body: { ok: false, error: "bet_closed" },
		});
	});

	it("참여 1일이면 베팅이 없다", async () => {
		const o = await owner("민지", null);
		expect((await place(await user(), { shareId: o.shareId, pick: "success" })).body).toEqual({ ok: false, error: "bet_closed" });
		expect(betRows()).toEqual([]);
	});

	it("자기 목표에는 걸 수 없다", async () => {
		const o = await owner();
		expect(await place(o.userId, { shareId: o.shareId, pick: "success" })).toEqual({ status: 403, body: { ok: false, error: "own_goal" } });
	});

	it("로그인 안 했으면 401", async () => {
		const o = await owner();
		expect((await place(undefined, { shareId: o.shareId, pick: "success" })).status).toBe(401);
	});

	it("선택이나 본문이 틀리면 400", async () => {
		const o = await owner();
		const bettor = await user();
		expect((await place(bettor, { shareId: o.shareId, pick: "maybe" })).status).toBe(400);
		expect((await place(bettor, { pick: "success" })).status).toBe(400);
		expect((await place(bettor, "success")).status).toBe(400);
	});

	it("존재하지 않는 링크와 형식이 다른 ID 는 404", async () => {
		const bettor = await user();
		expect((await place(bettor, { shareId: "AbCdEfGhIjKlMnOpQr_-09", pick: "success" })).status).toBe(404);
		expect((await place(bettor, { shareId: "short", pick: "success" })).status).toBe(404);
	});

	it("탈퇴한 뒤 남은 토큰으로 걸면 401 이고 남기지 않는다", async () => {
		const o = await owner();
		const bettor = await user();
		const cookie = await cookieOf(bettor);
		db.sql.prepare("DELETE FROM users WHERE id = ?").run(bettor);
		const res = await handlePlaceBet(
			new Request(`${PROD}/api/bets`, { method: "POST", headers: { cookie }, body: JSON.stringify({ shareId: o.shareId, pick: "success" }) }),
			env(),
			AT,
		);
		expect(res.status).toBe(401);
		expect(betRows()).toEqual([]);
	});

	it("건 사람이 탈퇴하면 이름 없이 남고, 주인이 탈퇴하면 지워진다", async () => {
		const a = await owner("가람");
		const b = await owner("나래");
		await place(a.userId, { shareId: b.shareId, pick: "success" });
		await place(b.userId, { shareId: a.shareId, pick: "fail" });
		db.sql.prepare("DELETE FROM users WHERE id = ?").run(a.userId);
		expect(betRows()).toEqual([
			{ owner_id: b.userId, bettor_id: null, goal_round: 0, pick: "success", created_at: AT.getTime(), updated_at: AT.getTime() },
		]);
	});
});

describe("GET /api/bets/mine", () => {
	it("지금 목표에 건 베팅 수와 최근에 걸거나 바꾼 순 목록, 고치기 전 목표에 건 베팅은 목표 바뀜으로", async () => {
		const o = await owner();
		const [a, b, c] = [await user("가람"), await user("나래"), await user("다솜")];
		await place(a, { shareId: o.shareId, pick: "success" }, kst("2026-12-24T10:00:00"));
		editGoal(o.userId);
		await place(b, { shareId: o.shareId, pick: "success" }, kst("2026-12-24T11:00:00"));
		await place(c, { shareId: o.shareId, pick: "fail" }, kst("2026-12-24T12:00:00"));
		await place(b, { shareId: o.shareId, pick: "fail" }, kst("2026-12-24T13:00:00"));
		expect(await mine(o.userId)).toEqual({
			status: 200,
			body: {
				ok: true,
				counts: { success: 0, fail: 2 },
				bets: [
					{ name: "나래", pick: "fail", goalChanged: false },
					{ name: "다솜", pick: "fail", goalChanged: false },
					{ name: "가람", pick: "success", goalChanged: true },
				],
			},
		});
	});

	it("건 사람이 탈퇴했으면 이름 없이 센다", async () => {
		const o = await owner();
		const bettor = await user();
		await place(bettor, { shareId: o.shareId, pick: "success" });
		db.sql.prepare("DELETE FROM users WHERE id = ?").run(bettor);
		expect((await mine(o.userId)).body).toEqual({
			ok: true,
			counts: { success: 1, fail: 0 },
			bets: [{ name: null, pick: "success", goalChanged: false }],
		});
	});

	it(`목록은 ${BETS_ON_ME_LIMIT}개까지, 수는 모두 센다`, async () => {
		const o = await owner();
		const insert = db.sql.prepare("INSERT INTO bets (owner_id, bettor_id, goal_round, pick, created_at, updated_at) VALUES (?, ?, 0, 'success', ?, ?)");
		for (let i = 0; i <= BETS_ON_ME_LIMIT; i++) insert.run(o.userId, await user(), i, i);
		const { body } = await mine(o.userId);
		expect(body.counts).toEqual({ success: BETS_ON_ME_LIMIT + 1, fail: 0 });
		expect(body.bets).toHaveLength(BETS_ON_ME_LIMIT);
	});

	it("목표가 없으면 404, 로그인 안 했으면 401", async () => {
		expect((await mine(await user())).status).toBe(404);
		expect((await mine(undefined)).status).toBe(401);
	});
});
