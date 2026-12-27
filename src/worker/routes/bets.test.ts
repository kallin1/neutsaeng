import { beforeEach, describe, expect, it } from "vitest";
import { createUser } from "../accounts.ts";
import { createTestD1, type TestD1 } from "../ai/d1-sqlite.test-helper.ts";
import type { AppEnv } from "../env.ts";
import { issueSession } from "../session.ts";
import { isBetOpen } from "../../shared/bet.ts";
import { addDays, SEASON_LAST_DAY } from "../../shared/day.ts";
import { editedGoalPeriodFrom, goalPeriodFrom } from "../../shared/goal.ts";
import type { ShareView } from "../../shared/share.ts";
import { BETS_ON_ME_LIMIT, handleBetsOnMe, handlePlaceBet } from "./bets.ts";
import { handleGoal } from "./goal.ts";
import { createShareLinkStmt, handleGetShare } from "./share.ts";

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
/** 마감일 전에 결과가 정해져 닫히지 않게 하루는 해 둔다 */
const checkFirstDay = (userId: string) => db.sql.prepare("INSERT INTO checks (user_id, judge_date, checked_at) VALUES (?, '2026-12-22', 1)").run(userId);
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
		checkFirstDay(o.userId);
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
		checkFirstDay(o.userId);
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

describe("결과가 정해지면 베팅을 닫는다", () => {
	const check = (u: string, d: string) => db.sql.prepare("INSERT INTO checks (user_id, judge_date, checked_at) VALUES (?, ?, 1)").run(u, d);
	const judge = (u: string, d: string, ok: boolean) =>
		db.sql.prepare("INSERT INTO judgments (user_id, judge_date, success) VALUES (?, ?, ?)").run(u, d, ok ? 1 : 0);
	const failToday = (u: string, d: string) => db.sql.prepare("INSERT INTO day_fails (user_id, judge_date, failed_at) VALUES (?, ?, 1)").run(u, d);
	const noonOf = (d: string) => kst(`${d}T12:00:00`);

	async function startedOn(startDate: string, periodFrom = goalPeriodFrom) {
		const o = await owner();
		const period = periodFrom(startDate)!;
		db.sql
			.prepare("UPDATE goals SET start_date = ?, bet_deadline_date = ? WHERE user_id = ?")
			.run(startDate, period.betDeadlineDate, o.userId);
		return { ...o, deadline: period.betDeadlineDate! };
	}

	it("참여 2~9일의 모든 경우에서 저장 SQL 과 isBetOpen 의 답이 같다", async () => {
		const seen = { open: 0, closed: 0 };
		const registered = [2, 3, 4, 5, 6, 7, 8, 9].map((days) => ({ days, periodFrom: goalPeriodFrom }));
		// 고친 목표의 마감일은 참여 2~3일일 때만 다르다
		const edited = [2, 3].map((days) => ({ days, periodFrom: editedGoalPeriodFrom }));
		for (const { days, periodFrom } of [...registered, ...edited]) {
			const start = addDays(SEASON_LAST_DAY, 1 - days);
			const deadline = periodFrom(start)!.betDeadlineDate!;
			// 마감일 다음 날까지 본다
			for (let past = 0; addDays(start, past - 1) <= deadline; past++) {
				const today = addDays(start, past);
				if (today > SEASON_LAST_DAY) continue;
				for (let bits = 0; bits < 2 ** past; bits++) {
					for (const todayState of ["none", "done", "failed"] as const) {
						// 새벽 4시부터 판정 cron 이 돌기 전까지는 어제 판정이 없다
						for (const yesterdayJudged of past === 0 ? [true] : [true, false]) {
							db.sql.exec("DELETE FROM users");
							const o = await startedOn(start, periodFrom);
							const bettor = await user();
							// 고치기 전 기록이 있어도 세지 않는다
							check(o.userId, addDays(start, -1));
							judge(o.userId, addDays(start, -1), true);
							for (let i = 0; i < past; i++) {
								const ok = (bits & (1 << i)) !== 0;
								if (ok) check(o.userId, addDays(start, i));
								if (i < past - 1 || yesterdayJudged) judge(o.userId, addDays(start, i), ok);
							}
							if (todayState === "done") check(o.userId, today);
							if (todayState === "failed") failToday(o.userId, today);

							const share = (await (await handleGetShare(env(), o.shareId, noonOf(today))).json()) as ShareView;
							const open = isBetOpen({ ...share, ...share.goal });
							const res = await place(bettor, { shareId: o.shareId, pick: "success" }, noonOf(today));
							const label = `${days}일 ${past}일 지남 ${bits.toString(2)} ${todayState} ${yesterdayJudged}`;
							if (open) expect(res.status, label).toBe(200);
							else expect(res, label).toEqual({ status: 403, body: { ok: false, error: "bet_closed" } });
							seen[open ? "open" : "closed"]++;
						}
					}
				}
			}
		}
		expect(seen.open).toBeGreaterThan(0);
		expect(seen.closed).toBeGreaterThan(0);
	}, 60_000);

	it("닫히면 이미 건 사람도 바꿀 수 없다", async () => {
		const o = await startedOn("2026-12-30");
		const bettor = await user();
		expect((await place(bettor, { shareId: o.shareId, pick: "success" }, noonOf("2026-12-30"))).status).toBe(200);
		failToday(o.userId, "2026-12-30");
		expect((await place(bettor, { shareId: o.shareId, pick: "fail" }, noonOf("2026-12-30"))).body).toEqual({ ok: false, error: "bet_closed" });
		expect(betRows()).toMatchObject([{ pick: "success" }]);
	});

	it("일찍 닫혀도 마감일까지 목표를 고칠 수 있고, 고치면 새 기간의 베팅이 열린다", async () => {
		const o = await startedOn("2026-12-24"); // 8일 참여, 마감일 12/27
		for (const d of ["24", "25", "26"]) judge(o.userId, `2026-12-${d}`, false);
		const bettor = await user();
		const bet = () => place(bettor, { shareId: o.shareId, pick: "success" }, noonOf("2026-12-27"));
		expect((await bet()).body).toEqual({ ok: false, error: "bet_closed" });
		const res = await handleGoal(
			new Request(`${PROD}/api/goal`, { method: "PUT", headers: { cookie: await cookieOf(o.userId, noonOf("2026-12-27")) }, body: JSON.stringify({ text: "하루 10분 운동" }) }),
			env(),
			noonOf("2026-12-27"),
		);
		expect(res.status).toBe(200);
		expect((await bet()).status).toBe(200);
	});

	it("마감일이 12/31 이면 1/1 03:59:59 까지 걸 수 있고, 04:00:00 부터는 닫힌다", async () => {
		const o = await startedOn("2026-12-30", editedGoalPeriodFrom);
		check(o.userId, "2026-12-30");
		const bettor = await user();
		const at = (t: string, pick: string) => place(bettor, { shareId: o.shareId, pick }, kst(t));
		expect((await at("2027-01-01T03:59:59", "success")).status).toBe(200);
		expect((await at("2027-01-01T04:00:00", "fail")).body).toEqual({ ok: false, error: "bet_closed" });
		expect(betRows()).toMatchObject([{ pick: "success" }]);
	});

	it("새벽 4시 경계: 03:59:59 의 실패는 그날 몫이고, 04:00:00 부터는 전날 체크가 없으면 실패로 센다", async () => {
		const o = await startedOn("2026-12-24"); // 8일 참여, 마감일 12/27. 3일 실패면 6일을 못 채운다
		judge(o.userId, "2026-12-24", false);
		judge(o.userId, "2026-12-25", false);
		const bettor = await user();
		const at = (t: string) => place(bettor, { shareId: o.shareId, pick: "success" }, kst(t));
		expect((await at("2026-12-27T03:59:59")).status).toBe(200);
		expect((await at("2026-12-27T04:00:00")).body).toEqual({ ok: false, error: "bet_closed" });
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
