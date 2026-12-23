import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createUser } from "../accounts.ts";
import { createTestD1, type TestD1 } from "../ai/d1-sqlite.test-helper.ts";
import type { AppEnv } from "../env.ts";
import { issueSession } from "../session.ts";
import { createShareLinkStmt, handleGetShare, handleMyShare, handleShare, handleShareView, shareMetaFor } from "./share.ts";

const PROD = "https://neutsaeng.conoz.workers.dev";
const kst = (s: string) => new Date(`${s}+09:00`);
const AT = kst("2026-12-24T21:00:00");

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

async function user(name = "민지"): Promise<string> {
	const userId = await createUser(db.d1, "kakao", `k-${crypto.randomUUID()}`, AT);
	db.sql.prepare("UPDATE users SET display_name = ? WHERE id = ?").run(name, userId);
	return userId;
}

async function userWithGoal(name = "민지", startDate = "2026-12-22"): Promise<string> {
	const userId = await user(name);
	db.sql
		.prepare("INSERT INTO goals (user_id, text, start_date, end_date, created_at, updated_at) VALUES (?, ?, ?, '2026-12-31', 0, 0)")
		.run(userId, "하루 30분 운동", startDate);
	await createShareLinkStmt(db.d1, userId, AT.getTime()).run();
	return userId;
}

async function cookieOf(userId: string): Promise<string> {
	return (await issueSession(env(), userId, AT)).map((c) => c.split(";")[0]).join("; ");
}

async function myLink(userId: string | undefined, now = AT) {
	const headers: Record<string, string> = {};
	if (userId) headers.cookie = await cookieOf(userId);
	const res = await handleMyShare(new Request(`${PROD}/api/share`, { headers }), env(), now);
	return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

async function view(shareId: string, now = AT) {
	const res = await handleGetShare(env(), shareId, now);
	return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

async function recordView(shareId: string, viewerId: string | undefined, now = AT) {
	const headers: Record<string, string> = {};
	if (viewerId) headers.cookie = await cookieOf(viewerId);
	const res = await handleShareView(new Request(`${PROD}/api/share/${shareId}/view`, { method: "POST", headers }), env(), shareId, now);
	return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

const viewRows = () => db.sql.prepare("SELECT viewer_id, owner_id, first_viewed_at FROM views").all();

function bet(ownerId: string, bettorId: string | null, pick: "success" | "fail", goalRound = 0, at = AT.getTime()) {
	db.sql
		.prepare("INSERT INTO bets (owner_id, bettor_id, goal_round, pick, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
		.run(ownerId, bettorId, goalRound, pick, at, at);
}

const editGoal = (userId: string) => db.sql.prepare("UPDATE goals SET text = '하루 1시간 운동', edited_at = 1 WHERE user_id = ?").run(userId);

const shareEvents = () => writeDataPoint.mock.calls.map((c) => c[0]).filter((p) => p.indexes[0] === "share").map((p) => p.blobs[0]);
const linkCount = () => (db.sql.prepare("SELECT COUNT(*) AS n FROM share_links").get() as { n: number }).n;

describe("GET /api/share", () => {
	it("목표를 등록할 때 만든 22자 링크를 돌려주고, 다시 불러도 같다", async () => {
		const owner = await userWithGoal();
		const first = await myLink(owner);
		expect(first.status).toBe(200);
		expect(first.body.shareId).toMatch(/^[A-Za-z0-9_-]{22}$/);
		expect((await myLink(owner)).body).toEqual(first.body);
		expect(linkCount()).toBe(1);
	});

	it("사람마다 다른 링크", async () => {
		const a = await myLink(await userWithGoal("가람"));
		const b = await myLink(await userWithGoal("나래"));
		expect(a.body.shareId).not.toBe(b.body.shareId);
	});

	it("목표가 없으면 404 이고 링크를 만들지 않는다", async () => {
		const res = await myLink(await user());
		expect(res).toEqual({ status: 404, body: { ok: false, error: "no_goal" } });
		expect(linkCount()).toBe(0);
	});

	it("목표는 있는데 링크가 빠졌으면 만들어 돌려준다", async () => {
		const owner = await userWithGoal();
		db.sql.prepare("DELETE FROM share_links WHERE user_id = ?").run(owner);
		const res = await myLink(owner);
		expect(res.status).toBe(200);
		expect(res.body.shareId).toMatch(/^[A-Za-z0-9_-]{22}$/);
		expect(linkCount()).toBe(1);
		expect(shareEvents()).toEqual(["link_created"]);
		expect((await myLink(owner)).body).toEqual(res.body);
		expect(shareEvents()).toEqual(["link_created"]);
	});

	it("로그인 안 했으면 401", async () => {
		expect((await myLink(undefined)).status).toBe(401);
	});

	it("탈퇴하면 링크도 사라진다", async () => {
		const owner = await userWithGoal();
		const { body } = await myLink(owner);
		db.sql.prepare("DELETE FROM users WHERE id = ?").run(owner);
		expect(linkCount()).toBe(0);
		expect((await view(body.shareId as string)).status).toBe(404);
	});
});

describe("createShareLinkStmt", () => {
	it("이미 링크가 있으면 새로 만들지 않는다", async () => {
		const owner = await userWithGoal();
		const r = await createShareLinkStmt(db.d1, owner, AT.getTime()).run();
		expect(r.meta.changes).toBe(0);
		expect(linkCount()).toBe(1);
	});

	it("목표가 없으면 만들지 않는다", async () => {
		await createShareLinkStmt(db.d1, await user(), AT.getTime()).run();
		expect(linkCount()).toBe(0);
	});
});

describe("0009 마이그레이션", () => {
	it("이미 목표가 있는 사람의 링크를 공유 ID 형식으로 채운다", () => {
		const sql = new DatabaseSync(":memory:");
		const dir = fileURLToPath(new URL("../../../migrations/", import.meta.url).href);
		const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
		const apply = (f: string) => sql.exec(readFileSync(join(dir, f), "utf8"));
		files.filter((f) => f < "0009").forEach(apply);
		for (const id of ["a", "b"]) {
			sql.prepare("INSERT INTO users (id, display_name, created_at) VALUES (?, '이름', 0)").run(id);
			sql.prepare("INSERT INTO goals (user_id, text, start_date, end_date, created_at, updated_at) VALUES (?, '운동', '2026-12-22', '2026-12-31', 0, 0)").run(id);
		}
		sql.prepare("INSERT INTO users (id, display_name, created_at) VALUES ('c', '목표 없음', 0)").run();
		apply("0009_share_link_unique.sql");

		const links = sql.prepare("SELECT id, user_id FROM share_links ORDER BY user_id").all() as { id: string; user_id: string }[];
		expect(links.map((l) => l.user_id)).toEqual(["a", "b"]);
		for (const l of links) expect(l.id).toMatch(/^[A-Za-z0-9_-]{22}$/);
		expect(links[0]!.id).not.toBe(links[1]!.id);
	});
});

describe("GET /api/share/:id", () => {
	it("이름·목표·기간·기록판·오늘 체크 여부·남은 날·베팅 마감·베팅 수만 내보낸다", async () => {
		const owner = await userWithGoal("민지", "2026-12-22");
		const { body } = await myLink(owner);
		db.sql.prepare("INSERT INTO checks (user_id, judge_date, checked_at, note) VALUES (?, '2026-12-22', 1, '비밀 기록')").run(owner);
		db.sql.prepare("INSERT INTO judgments (user_id, judge_date, success) VALUES (?, '2026-12-22', 1), (?, '2026-12-23', 0)").run(owner, owner);
		db.sql.prepare("INSERT INTO checks (user_id, judge_date, checked_at, note) VALUES (?, '2026-12-24', 2, NULL)").run(owner);

		const res = await view(body.shareId as string);
		expect(res).toEqual({
			status: 200,
			body: {
				ok: true,
				displayName: "민지",
				goal: { text: "하루 30분 운동", startDate: "2026-12-22", endDate: "2026-12-31" },
				today: "2026-12-24",
				results: { "2026-12-22": "success", "2026-12-23": "fail" },
				todayDone: true,
				daysLeft: 8,
				betDeadlineDate: null,
				betCounts: { success: 0, fail: 0 },
			},
		});
	});

	it("베팅 수는 지금 목표에 건 것만 센다(건 사람이 탈퇴한 베팅 포함)", async () => {
		const owner = await userWithGoal();
		db.sql.prepare("UPDATE goals SET bet_deadline_date = '2026-12-26' WHERE user_id = ?").run(owner);
		const { body } = await myLink(owner);
		bet(owner, await user("가람"), "success");
		editGoal(owner);
		bet(owner, await user("나래"), "fail", 1);
		bet(owner, await user("다솜"), "success", 1);
		bet(owner, null, "fail", 1);
		expect((await view(body.shareId as string)).body).toMatchObject({
			betDeadlineDate: "2026-12-26",
			betCounts: { success: 1, fail: 2 },
		});
	});

	it("오늘 아직 안 했으면 todayDone false", async () => {
		const { body } = await myLink(await userWithGoal());
		expect((await view(body.shareId as string)).body).toMatchObject({ todayDone: false });
	});

	it("없는 ID 와 형식이 다른 ID 는 404", async () => {
		expect((await view("AbCdEfGhIjKlMnOpQr_-09")).status).toBe(404);
		expect((await view("short")).status).toBe(404);
	});
});

describe("POST /api/share/:id/view", () => {
	async function ownerLink(name = "민지") {
		const owner = await userWithGoal(name);
		const { body } = await myLink(owner);
		return { owner, shareId: body.shareId as string };
	}

	it("로그인한 사람이 남의 링크를 열면 처음 연 시각을 남긴다", async () => {
		const { owner, shareId } = await ownerLink();
		const viewer = await user("가람");
		expect(await recordView(shareId, viewer)).toEqual({ status: 200, body: { ok: true, myBet: null, goalChanged: false } });
		expect(viewRows()).toEqual([{ viewer_id: viewer, owner_id: owner, first_viewed_at: AT.getTime() }]);
	});

	it("지금 목표에 건 내 베팅을 돌려준다", async () => {
		const { owner, shareId } = await ownerLink();
		const viewer = await user("가람");
		bet(owner, viewer, "fail");
		bet(owner, await user("나래"), "success");
		expect((await recordView(shareId, viewer)).body).toEqual({ ok: true, myBet: { pick: "fail", updatedAt: AT.getTime() }, goalChanged: false });
	});

	it("목표가 바뀌면 고치기 전 목표에 건 베팅은 내 베팅이 아니다", async () => {
		const { owner, shareId } = await ownerLink();
		const viewer = await user("가람");
		bet(owner, viewer, "fail");
		editGoal(owner);
		expect((await recordView(shareId, viewer)).body).toEqual({ ok: true, myBet: null, goalChanged: true });
		bet(owner, viewer, "success", 1);
		expect((await recordView(shareId, viewer)).body).toMatchObject({ myBet: { pick: "success" }, goalChanged: false });
	});

	it("다시 열어도 처음 시각을 그대로 둔다", async () => {
		const { shareId } = await ownerLink();
		const viewer = await user("가람");
		await recordView(shareId, viewer);
		await recordView(shareId, viewer, kst("2026-12-26T21:00:00"));
		expect(viewRows()).toMatchObject([{ first_viewed_at: AT.getTime() }]);
	});

	it("자기 링크는 남기지 않는다", async () => {
		const { owner, shareId } = await ownerLink();
		expect((await recordView(shareId, owner)).status).toBe(200);
		expect(viewRows()).toEqual([]);
	});

	it("로그인 안 했으면 401 이고 남기지 않는다", async () => {
		const { shareId } = await ownerLink();
		expect((await recordView(shareId, undefined)).status).toBe(401);
		expect(viewRows()).toEqual([]);
	});

	it("존재하지 않는 링크와 형식이 다른 ID 는 404", async () => {
		const viewer = await user("가람");
		expect((await recordView("AbCdEfGhIjKlMnOpQr_-09", viewer)).status).toBe(404);
		expect((await recordView("short", viewer)).status).toBe(404);
	});

	it("탈퇴한 뒤 남은 토큰으로 열면 오류 없이 남기지 않는다", async () => {
		const { shareId } = await ownerLink();
		const viewer = await user("가람");
		const cookie = await cookieOf(viewer);
		db.sql.prepare("DELETE FROM users WHERE id = ?").run(viewer);
		const res = await handleShareView(new Request(`${PROD}/api/share/${shareId}/view`, { method: "POST", headers: { cookie } }), env(), shareId, AT);
		expect(res.status).toBe(200);
		expect(viewRows()).toEqual([]);
	});

	it("어느 한쪽이 탈퇴하면 기록이 지워진다", async () => {
		const a = await ownerLink("가람");
		const b = await ownerLink("나래");
		await recordView(a.shareId, b.owner);
		await recordView(b.shareId, a.owner);
		expect(viewRows()).toHaveLength(2);
		db.sql.prepare("DELETE FROM users WHERE id = ?").run(a.owner);
		expect(viewRows()).toEqual([]);
	});
});

describe("/s/:id OG 메타", () => {
	it("링크 주인의 이름과 목표로 메타를 만든다", async () => {
		const { body } = await myLink(await userWithGoal("민지"));
		expect(await shareMetaFor(db.d1, body.shareId as string)).toMatchObject({ title: "민지의 늦생: 하루 30분 운동" });
	});

	it("없는 ID 면 메타 없이 index.html 을 그대로 준다", async () => {
		const page = new Response("<html><head></head></html>", { headers: { etag: "abc" } });
		const fetch = vi.fn(async () => page);
		const e = { ...env(), ASSETS: { fetch } } as unknown as AppEnv;
		const url = new URL(`${PROD}/s/AbCdEfGhIjKlMnOpQr_-09`);
		expect(await shareMetaFor(db.d1, "AbCdEfGhIjKlMnOpQr_-09")).toBeNull();
		expect(await handleShare(new Request(url), e, url)).toBe(page);
		expect(String((fetch.mock.calls[0] as unknown as [Request])[0].url)).toBe(`${PROD}/`);
	});
});
