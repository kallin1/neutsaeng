import { beforeEach, describe, expect, it, vi } from "vitest";
import { createUser } from "../accounts.ts";
import { createTestD1, type TestD1 } from "../ai/d1-sqlite.test-helper.ts";
import type { AppEnv } from "../env.ts";
import { issueSession } from "../session.ts";
import { handleFriends } from "./friends.ts";
import { handleGoal } from "./goal.ts";
import { handleHome } from "./home.ts";
import { handleGetShare } from "./share.ts";

const PROD = "https://neutsaeng.conoz.workers.dev";
const kst = (s: string) => new Date(`${s}+09:00`);
const REGISTER_AT = kst("2026-12-22T21:00:00");

let db: TestD1;
let writeDataPoint: ReturnType<typeof vi.fn>;

beforeEach(() => {
	db = createTestD1();
	writeDataPoint = vi.fn();
});

function env(): AppEnv {
	return {
		DB: db.d1,
		APP_ORIGIN: PROD,
		SESSION_SIGNING_KEY: "test-signing-key",
		EVENTS: { writeDataPoint },
	} as unknown as AppEnv;
}

const shareLinks = () => db.sql.prepare("SELECT id, user_id FROM share_links").all() as { id: string; user_id: string }[];
const shareEvents = () => writeDataPoint.mock.calls.map((c) => c[0]).filter((p) => p.indexes[0] === "share").map((p) => p.blobs[0]);

function login(now: Date): Promise<string> {
	return createUser(db.d1, "kakao", `k-${crypto.randomUUID()}`, now);
}

/** 액세스 토큰은 15분이라 요청 시각에 맞춰 발급한다. */
async function sessionCookie(userId: string, now: Date): Promise<string> {
	return (await issueSession(env(), userId, now)).map((c) => c.split(";")[0]).join("; ");
}

type Method = "GET" | "POST" | "PUT";

function call(method: Method, body: unknown, cookie?: string): Request {
	const headers: Record<string, string> = cookie ? { cookie } : {};
	if (method === "GET") return new Request(`${PROD}/api/goal`, { headers });
	return new Request(`${PROD}/api/goal`, { method, headers, body: typeof body === "string" ? body : JSON.stringify(body) });
}

async function send(method: Method, body: unknown, userId: string | undefined, now: Date) {
	const cookie = userId ? await sessionCookie(userId, now) : undefined;
	const res = await handleGoal(call(method, body, cookie), env(), now);
	return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

describe("POST /api/goal", () => {
	it("오늘 판정일부터 12/31까지, 수정 기한을 저장한다", async () => {
		const userId = await login(REGISTER_AT);
		const res = await send("POST", { text: "  하루 30분 운동  " }, userId, REGISTER_AT);
		expect(res).toEqual({
			status: 200,
			body: {
				ok: true,
				goal: {
					text: "하루 30분 운동",
					startDate: "2026-12-22",
					endDate: "2026-12-31",
					joinedDays: 10,
					editDeadlineDate: "2026-12-26",
					edited: false,
					editableToday: true,
				},
			},
		});
		expect(db.sql.prepare("SELECT text, start_date, end_date, bet_deadline_date FROM goals WHERE user_id = ?").get(userId)).toEqual({
			text: "하루 30분 운동",
			start_date: "2026-12-22",
			end_date: "2026-12-31",
			bet_deadline_date: "2026-12-26",
		});
	});

	it("새벽 4시 전이면 전날 판정일로 등록한다", async () => {
		const now = kst("2026-12-23T03:59:59");
		const userId = await login(now);
		const res = await send("POST", { text: "책 20쪽 읽기" }, userId, now);
		expect(res.body.goal).toMatchObject({ startDate: "2026-12-22", joinedDays: 10 });
	});

	it("12/31 에 등록하면 참여 1일, 수정 없음", async () => {
		const now = kst("2026-12-31T12:00:00");
		const userId = await login(now);
		const res = await send("POST", { text: "책 20쪽 읽기" }, userId, now);
		expect(res.body.goal).toMatchObject({ startDate: "2026-12-31", joinedDays: 1, editDeadlineDate: null, editableToday: false });
	});

	it("1/1 새벽 4시부터는 시즌 종료", async () => {
		const before = kst("2027-01-01T03:59:59");
		expect((await send("POST", { text: "책 20쪽 읽기" }, await login(before), before)).status).toBe(200);
		const now = kst("2027-01-01T04:00:00");
		const userId = await login(now);
		expect(await send("POST", { text: "책 20쪽 읽기" }, userId, now)).toMatchObject({ status: 400, body: { error: "season_over" } });
	});

	it("공유 링크를 함께 만들고 링크 생성 지표를 남긴다", async () => {
		const userId = await login(REGISTER_AT);
		await send("POST", { text: "하루 30분 운동" }, userId, REGISTER_AT);
		const links = shareLinks();
		expect(links).toHaveLength(1);
		expect(links[0]).toMatchObject({ user_id: userId });
		expect(links[0]!.id).toMatch(/^[A-Za-z0-9_-]{22}$/);
		expect(shareEvents()).toEqual(["link_created"]);
	});

	it("이미 목표가 있어 거절되면 링크를 새로 만들지 않는다", async () => {
		const userId = await login(REGISTER_AT);
		await send("POST", { text: "하루 30분 운동" }, userId, REGISTER_AT);
		await send("POST", { text: "다른 목표" }, userId, REGISTER_AT);
		expect(shareLinks()).toHaveLength(1);
		expect(shareEvents()).toEqual(["link_created"]);
	});

	it("이미 목표가 있으면 409, 기존 목표는 그대로", async () => {
		const userId = await login(REGISTER_AT);
		await send("POST", { text: "하루 30분 운동" }, userId, REGISTER_AT);
		expect(await send("POST", { text: "물 2리터" }, userId, REGISTER_AT)).toMatchObject({ status: 409, body: { error: "goal_exists" } });
		expect(db.sql.prepare("SELECT text FROM goals WHERE user_id = ?").get(userId)).toEqual({ text: "하루 30분 운동" });
	});

	it("비었거나 20자를 넘거나 형식이 틀리면 400", async () => {
		const userId = await login(REGISTER_AT);
		for (const body of [{ text: "   " }, { text: "가".repeat(21) }, { text: 30 }, {}, "not json"]) {
			expect(await send("POST", body, userId, REGISTER_AT)).toMatchObject({ status: 400, body: { error: "bad_goal" } });
		}
		expect((await send("POST", { text: "가".repeat(20) }, userId, REGISTER_AT)).status).toBe(200);
	});

	it("위험한 목표는 저장하지 않는다", async () => {
		const userId = await login(REGISTER_AT);
		expect(await send("POST", { text: "일주일 굶기" }, userId, REGISTER_AT)).toMatchObject({ status: 400, body: { error: "dangerous_goal" } });
		expect(db.sql.prepare("SELECT 1 FROM goals WHERE user_id = ?").get(userId)).toBeUndefined();
	});

	it("로그인 안 했으면 401", async () => {
		expect((await send("POST", { text: "책 20쪽 읽기" }, undefined, REGISTER_AT)).status).toBe(401);
	});

	it("탈퇴해 사용자가 없으면 남은 토큰이 있어도 401", async () => {
		const userId = await login(REGISTER_AT);
		const cookie = await sessionCookie(userId, REGISTER_AT);
		db.sql.prepare("DELETE FROM users WHERE id = ?").run(userId);
		const res = await handleGoal(call("POST", { text: "책 20쪽 읽기" }, cookie), env(), REGISTER_AT);
		expect(res.status).toBe(401);
	});
});

describe("PUT /api/goal", () => {
	const EDIT_AT = kst("2026-12-25T10:00:00");

	async function registered() {
		const userId = await login(REGISTER_AT);
		await send("POST", { text: "하루 30분 운동" }, userId, REGISTER_AT);
		return userId;
	}

	it("고치면 그날부터 12/31까지로 기간을 다시 정한다", async () => {
		const userId = await registered();
		expect(await send("PUT", { text: "하루 40분 운동" }, userId, EDIT_AT)).toMatchObject({
			status: 200,
			body: { goal: { text: "하루 40분 운동", startDate: "2026-12-25", endDate: "2026-12-31", joinedDays: 7, editDeadlineDate: "2026-12-27", edited: true } },
		});
		expect(db.sql.prepare("SELECT start_date, end_date, bet_deadline_date FROM goals WHERE user_id = ?").get(userId)).toEqual({
			start_date: "2026-12-25",
			end_date: "2026-12-31",
			bet_deadline_date: "2026-12-27",
		});
	});

	it("등록 당일에도 고칠 수 있다", async () => {
		const userId = await registered();
		expect((await send("PUT", { text: "하루 40분 운동" }, userId, REGISTER_AT)).body.goal).toMatchObject({
			startDate: "2026-12-22",
			editDeadlineDate: "2026-12-26",
		});
	});

	it("마감 판정일 경계: 12/27 03:59:59 까지는 12/26 몫으로 12/26 부터 다시, 04:00:00 부터는 안 된다", async () => {
		const a = await registered();
		expect((await send("PUT", { text: "하루 40분 운동" }, a, kst("2026-12-27T03:59:59"))).body.goal).toMatchObject({ startDate: "2026-12-26", joinedDays: 6 });
		const b = await registered();
		expect(await send("PUT", { text: "하루 40분 운동" }, b, kst("2026-12-27T04:00:00"))).toMatchObject({
			status: 403,
			body: { error: "edit_not_allowed" },
		});
	});

	it("고치기 전 기록은 지우지 않고, 홈과 공유와 친구 화면의 기록에서는 뺀다", async () => {
		const userId = await registered();
		const viewer = await login(REGISTER_AT);
		const check = db.sql.prepare("INSERT INTO checks (user_id, judge_date, checked_at, note) VALUES (?, ?, 0, NULL)");
		const judge = db.sql.prepare("INSERT INTO judgments (user_id, judge_date, success) VALUES (?, ?, ?)");
		check.run(userId, "2026-12-22");
		judge.run(userId, "2026-12-22", 1);
		judge.run(userId, "2026-12-23", 0);
		check.run(userId, "2026-12-24");
		// 고친 날의 체크는 고치기 전에 했어도 새 기간 1일째로 남는다
		check.run(userId, "2026-12-25");
		await send("PUT", { text: "하루 40분 운동" }, userId, EDIT_AT);
		db.sql.prepare("INSERT INTO reveals (owner_id, viewer_id, revealed_at) VALUES (?, ?, 0)").run(userId, viewer);

		const shareId = shareLinks()[0]!.id;
		const read = async (handler: typeof handleHome, id: string, now: Date) =>
			(await (await handler(new Request(PROD, { headers: { cookie: await sessionCookie(id, now) } }), env(), now)).json()) as Record<string, unknown>;
		const share = async (now: Date) => (await (await handleGetShare(env(), shareId, now)).json()) as Record<string, unknown>;
		const friendResults = async (now: Date) =>
			((await read(handleFriends, viewer, now)).friends as { visible: { results: unknown } }[])[0]!.visible.results;

		expect(await read(handleHome, userId, EDIT_AT)).toMatchObject({ results: {}, yesterday: null, todayCheck: { judgeDate: "2026-12-25" } });
		expect(await share(EDIT_AT)).toMatchObject({ results: {}, todayDone: true });
		expect(await friendResults(EDIT_AT)).toEqual({});

		const next = kst("2026-12-26T04:00:00");
		const results = { "2026-12-25": "success" };
		expect((await read(handleHome, userId, next)).results).toEqual(results);
		expect((await share(next)).results).toEqual(results);
		expect(await friendResults(next)).toEqual(results);
		expect(db.sql.prepare("SELECT COUNT(*) AS n FROM checks WHERE user_id = ?").get(userId)).toEqual({ n: 3 });
		expect(db.sql.prepare("SELECT COUNT(*) AS n FROM judgments WHERE user_id = ?").get(userId)).toEqual({ n: 2 });
	});

	it.each([
		// 등록 시각, 고친 시각, 시작일, 새 수정 기한(이미 고쳐서 쓰이지 않는다)
		["2026-12-28T12:00:00", "2026-12-29T12:00:00", "2026-12-29", "2026-12-29"],
		["2026-12-29T12:00:00", "2026-12-30T03:59:59", "2026-12-29", "2026-12-29"],
		["2026-12-30T12:00:00", "2026-12-30T12:00:00", "2026-12-30", "2026-12-30"],
		["2026-12-30T12:00:00", "2026-12-31T03:59:59", "2026-12-30", "2026-12-30"],
	])("%s 에 등록하고 수정 기한인 %s 에 고치면 그날부터 다시 시작한다", async (registerAt, editAt, startDate, editDeadlineDate) => {
		const userId = await login(kst(registerAt));
		await send("POST", { text: "책 20쪽 읽기" }, userId, kst(registerAt));
		expect(await send("PUT", { text: "책 30쪽 읽기" }, userId, kst(editAt))).toMatchObject({
			status: 200,
			body: { goal: { startDate, editDeadlineDate, editableToday: false } },
		});
		expect(db.sql.prepare("SELECT start_date, bet_deadline_date FROM goals WHERE user_id = ?").get(userId)).toEqual({
			start_date: startDate,
			bet_deadline_date: editDeadlineDate,
		});
	});

	it("12/30 이 마감일이면 12/31 04:00:00 부터는 고칠 수 없다", async () => {
		const now = kst("2026-12-30T12:00:00");
		const userId = await login(now);
		await send("POST", { text: "책 20쪽 읽기" }, userId, now);
		expect(await send("PUT", { text: "책 30쪽 읽기" }, userId, kst("2026-12-31T04:00:00"))).toMatchObject({
			status: 403,
			body: { error: "edit_not_allowed" },
		});
	});

	it("한 번 고치면 다시는 못 고친다", async () => {
		const userId = await registered();
		await send("PUT", { text: "하루 40분 운동" }, userId, EDIT_AT);
		expect(await send("PUT", { text: "하루 50분 운동" }, userId, EDIT_AT)).toMatchObject({ status: 409, body: { error: "already_edited" } });
		expect(db.sql.prepare("SELECT text FROM goals WHERE user_id = ?").get(userId)).toEqual({ text: "하루 40분 운동" });
	});

	it("참여 1일이면 고칠 수 없다", async () => {
		const now = kst("2026-12-31T12:00:00");
		const userId = await login(now);
		await send("POST", { text: "책 20쪽 읽기" }, userId, now);
		expect((await send("PUT", { text: "책 30쪽 읽기" }, userId, now)).status).toBe(403);
	});

	it("같은 문구면 고친 것으로 치지 않는다", async () => {
		const userId = await registered();
		expect(await send("PUT", { text: "하루 30분 운동" }, userId, EDIT_AT)).toMatchObject({ status: 400, body: { error: "same_goal" } });
		expect((await send("PUT", { text: "하루 40분 운동" }, userId, EDIT_AT)).status).toBe(200);
	});

	it("목표가 없으면 404", async () => {
		const userId = await login(EDIT_AT);
		expect(await send("PUT", { text: "하루 40분 운동" }, userId, EDIT_AT)).toMatchObject({ status: 404, body: { error: "no_goal" } });
	});

	it("위험한 목표로는 고칠 수 없다", async () => {
		const userId = await registered();
		expect(await send("PUT", { text: "일주일 굶기" }, userId, EDIT_AT)).toMatchObject({ status: 400, body: { error: "dangerous_goal" } });
	});

	it("로그인 안 했으면 401", async () => {
		expect((await send("PUT", { text: "하루 40분 운동" }, undefined, EDIT_AT)).status).toBe(401);
	});

	it("고치면 그날 사전 생성 문구만 지우고, 다른 날 문구와 보여준 문구는 둔다", async () => {
		const userId = await registered();
		const insertPregen = db.sql.prepare("INSERT INTO pregen_copies (user_id, judge_date, status, updated_at) VALUES (?, ?, 'done', 0)");
		insertPregen.run(userId, "2026-12-24");
		insertPregen.run(userId, "2026-12-25");
		db.sql
			.prepare("INSERT INTO copies (user_id, judge_date, kind, text, created_at) VALUES (?, '2026-12-25', 'praise', '칭찬', 0)")
			.run(userId);

		await send("PUT", { text: "하루 40분 운동" }, userId, EDIT_AT);
		expect(db.sql.prepare("SELECT judge_date FROM pregen_copies WHERE user_id = ?").all(userId)).toEqual([{ judge_date: "2026-12-24" }]);
		expect(db.sql.prepare("SELECT COUNT(*) AS n FROM copies WHERE user_id = ?").get(userId)).toEqual({ n: 1 });
	});

	it("수정이 거절되면 사전 생성 문구도 그대로", async () => {
		const userId = await registered();
		db.sql.prepare("INSERT INTO pregen_copies (user_id, judge_date, status, updated_at) VALUES (?, '2026-12-25', 'done', 0)").run(userId);
		await send("PUT", { text: "하루 30분 운동" }, userId, EDIT_AT);
		expect(db.sql.prepare("SELECT COUNT(*) AS n FROM pregen_copies WHERE user_id = ?").get(userId)).toEqual({ n: 1 });
	});

	it("마감이 지나 거절되면 사전 생성 문구도 그대로", async () => {
		const userId = await registered();
		db.sql.prepare("INSERT INTO pregen_copies (user_id, judge_date, status, updated_at) VALUES (?, '2026-12-27', 'done', 0)").run(userId);
		await send("PUT", { text: "하루 40분 운동" }, userId, kst("2026-12-27T10:00:00"));
		expect(db.sql.prepare("SELECT COUNT(*) AS n FROM pregen_copies WHERE user_id = ?").get(userId)).toEqual({ n: 1 });
	});
});

describe("GET /api/goal", () => {
	it("저장된 목표와 기간을 돌려준다", async () => {
		const userId = await login(REGISTER_AT);
		await send("POST", { text: "하루 30분 운동" }, userId, REGISTER_AT);
		expect(await send("GET", null, userId, kst("2026-12-23T12:00:00"))).toEqual({
			status: 200,
			body: {
				ok: true,
				goal: {
					text: "하루 30분 운동",
					startDate: "2026-12-22",
					endDate: "2026-12-31",
					joinedDays: 10,
					editDeadlineDate: "2026-12-26",
					edited: false,
					editableToday: true,
				},
			},
		});
	});

	it("오늘 고칠 수 있는지는 서버 시각의 판정일로 정한다", async () => {
		const userId = await login(REGISTER_AT);
		await send("POST", { text: "하루 30분 운동" }, userId, REGISTER_AT);
		const editable = async (at: string) => ((await send("GET", null, userId, kst(at))).body.goal as { editableToday: boolean }).editableToday;
		expect(await editable("2026-12-22T21:00:00")).toBe(true);
		expect(await editable("2026-12-27T03:59:59")).toBe(true);
		expect(await editable("2026-12-27T04:00:00")).toBe(false);
	});

	it("고친 뒤에는 고친 목표를 돌려주고, 오늘 다시 고칠 수 없다", async () => {
		const userId = await login(REGISTER_AT);
		await send("POST", { text: "하루 30분 운동" }, userId, REGISTER_AT);
		const editAt = kst("2026-12-25T10:00:00");
		await send("PUT", { text: "하루 40분 운동" }, userId, editAt);
		expect((await send("GET", null, userId, editAt)).body.goal).toMatchObject({ text: "하루 40분 운동", edited: true, editableToday: false });
	});

	it("목표가 없으면 404", async () => {
		const userId = await login(REGISTER_AT);
		expect(await send("GET", null, userId, REGISTER_AT)).toMatchObject({ status: 404, body: { error: "no_goal" } });
	});

	it("로그인 안 했으면 401", async () => {
		expect((await send("GET", null, undefined, REGISTER_AT)).status).toBe(401);
	});
});
