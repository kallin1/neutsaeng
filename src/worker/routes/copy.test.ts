import { describe, expect, it } from "vitest";
import { judgeDateOf } from "../../shared/day.ts";
import { createTestD1 } from "../ai/d1-sqlite.test-helper.ts";
import type { AppEnv } from "../env.ts";
import { issueSession } from "../session.ts";
import { handleCopy } from "./copy.ts";

const USER = "u1";

function env(origin = "https://neutsaeng.conoz.workers.dev"): AppEnv {
	const { d1, sql } = createTestD1();
	const today = judgeDateOf(new Date());
	sql.prepare("INSERT INTO users (id, display_name, created_at) VALUES (?, '참여자', 0)").run(USER);
	sql
		.prepare("INSERT INTO goals (user_id, text, start_date, end_date, created_at, updated_at) VALUES (?, '하루 30분 운동', ?, ?, 0, 0)")
		.run(USER, today, today);
	sql.prepare("INSERT INTO checks (user_id, judge_date, checked_at, note) VALUES (?, ?, 0, NULL)").run(USER, today);
	return { DB: d1, APP_ORIGIN: origin, AI_DAILY_CAP: "100", OPENAI_API_KEY: "", SESSION_SIGNING_KEY: "test-signing-key" } as unknown as AppEnv;
}

async function post(body: unknown, e: AppEnv, loggedIn = true): Promise<Request> {
	const cookie = loggedIn ? (await issueSession(e, USER, new Date())).map((c) => c.split(";")[0]).join("; ") : "";
	return new Request("http://x/api/copy", { method: "POST", body: JSON.stringify(body), headers: cookie ? { cookie } : {} });
}

describe("POST /api/copy", () => {
	it("로그인 안 했으면 401", async () => {
		const e = env();
		expect((await handleCopy(await post({}, e, false), e)).status).toBe(401);
	});

	it("로컬 주소여도 로그인 안 했으면 401", async () => {
		const e = env("http://localhost:5173");
		expect((await handleCopy(await post({}, e, false), e)).status).toBe(401);
	});

	it("오늘·어제 말고 다른 판정일은 400", async () => {
		const e = env();
		const res = await handleCopy(await post({ judgeDate: "2026-01-01" }, e), e);
		expect(res.status).toBe(400);
	});

	it("체크한 날은 칭찬을 준다(키가 없으면 공용 문구)", async () => {
		const e = env();
		const res = await handleCopy(await post({}, e), e);
		expect(res.status).toBe(200);
		const body = (await res.json()) as { copy: { kind: string; source: string; reason: string } };
		expect(body.copy).toMatchObject({ kind: "praise", source: "common", reason: "ai_off" });
	});

	it("settle 이면 AI 없이 정해 저장하고 다음 조회도 같은 문구", async () => {
		const e = env();
		const settled = (await (await handleCopy(await post({ settle: true }, e), e)).json()) as { copy: unknown };
		const again = (await (await handleCopy(await post({}, e), e)).json()) as { copy: unknown };
		expect(settled.copy).toMatchObject({ kind: "praise", source: "common" });
		expect(again.copy).toEqual(settled.copy);
	});
});
