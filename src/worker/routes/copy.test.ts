import { describe, expect, it } from "vitest";
import { judgeDateOf } from "../../shared/day.ts";
import { createTestD1 } from "../ai/d1-sqlite.test-helper.ts";
import type { AppEnv } from "../env.ts";
import { DEV_USER_ID } from "../session.ts";
import { handleCopy } from "./copy.ts";

function env(origin: string, devMode: string | null = "1"): AppEnv {
	const { d1, sql } = createTestD1();
	const today = judgeDateOf(new Date());
	sql.prepare("INSERT INTO users (id, display_name, created_at) VALUES (?, '개발', 0)").run(DEV_USER_ID);
	sql
		.prepare("INSERT INTO goals (user_id, text, start_date, end_date, created_at, updated_at) VALUES (?, '하루 30분 운동', ?, ?, 0, 0)")
		.run(DEV_USER_ID, today, today);
	sql.prepare("INSERT INTO checks (user_id, judge_date, checked_at, note) VALUES (?, ?, 0, NULL)").run(DEV_USER_ID, today);
	return { DB: d1, APP_ORIGIN: origin, DEV_MODE: devMode ?? undefined, AI_DAILY_CAP: "100", OPENAI_API_KEY: "" } as unknown as AppEnv;
}

const post = (body: unknown) => new Request("http://x/api/copy", { method: "POST", body: JSON.stringify(body) });

describe("POST /api/copy", () => {
	it("운영에서 로그인 안 했으면 401(개발용 사용자로 대신하지 않는다)", async () => {
		const res = await handleCopy(post({}), env("https://neutsaeng.conoz.workers.dev"));
		expect(res.status).toBe(401);
	});

	it("개발 모드로 잘못 배포돼 APP_ORIGIN 이 localhost 여도 DEV_MODE 가 없으면 401", async () => {
		const res = await handleCopy(post({}), env("http://localhost:5173", null));
		expect(res.status).toBe(401);
	});

	it("운영 주소에 DEV_MODE 가 있어도 개발용 사용자로 대신하지 않는다", async () => {
		const res = await handleCopy(post({}), env("https://neutsaeng.conoz.workers.dev", "1"));
		expect(res.status).toBe(401);
	});

	it("오늘·어제 말고 다른 판정일은 400", async () => {
		const res = await handleCopy(post({ judgeDate: "2026-01-01" }), env("http://localhost:5173"));
		expect(res.status).toBe(400);
	});

	it("체크한 날은 칭찬을 준다(키가 없으면 공용 문구)", async () => {
		const res = await handleCopy(post({}), env("http://localhost:5173"));
		expect(res.status).toBe(200);
		const body = (await res.json()) as { copy: { kind: string; source: string; reason: string } };
		expect(body.copy).toMatchObject({ kind: "praise", source: "common", reason: "ai_off" });
	});
});
