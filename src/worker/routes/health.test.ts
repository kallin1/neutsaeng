import { beforeEach, describe, expect, it } from "vitest";
import { createTestD1, type TestD1 } from "../ai/d1-sqlite.test-helper.ts";
import { handleApi } from "./api.ts";
import { checkCronHealth, expectedJudgeDate, handleCronHealth, handleHealth } from "./health.ts";

/** KST 시각 → Date */
const kst = (m: number, d: number, h: number, min = 0, s = 0, y = 2026) => new Date(Date.UTC(y, m - 1, d, h - 9, min, s));

let db: TestD1;
beforeEach(() => {
	db = createTestD1();
});

function addRun(judgeDate: string) {
	db.sql.prepare("INSERT INTO cron_runs (job, judge_date, finished_at) VALUES ('judge', ?, 0)").run(judgeDate);
}

describe("expectedJudgeDate", () => {
	it("04:30 전에는 그 전전날, 04:30 부터는 전날 판정이 있어야 한다", () => {
		// 12/25 04:29:59 → 아직 12/24 판정 유예 중 → 12/23 까지
		expect(expectedJudgeDate(kst(12, 25, 4, 29, 59))).toBe("2026-12-23");
		expect(expectedJudgeDate(kst(12, 25, 4, 30, 0))).toBe("2026-12-24");
	});

	it("자정~04:00 은 아직 전날 판정일이다", () => {
		expect(expectedJudgeDate(kst(12, 26, 1, 0))).toBe("2026-12-24");
	});

	it("시즌이 끝나면 12/31 에서 멈춘다", () => {
		expect(expectedJudgeDate(kst(1, 1, 4, 30, 0, 2027))).toBe("2026-12-31");
		expect(expectedJudgeDate(kst(1, 5, 12, 0, 0, 2027))).toBe("2026-12-31");
	});
});

describe("checkCronHealth", () => {
	const at = kst(12, 25, 5, 0);

	it("기록이 하나도 없으면 첫 판정을 기다리는 중(정상)", async () => {
		expect(await checkCronHealth(db.d1, at)).toMatchObject({ ok: true, status: "waiting_first_run" });
	});

	it("직전 판정일 기록이 있으면 정상", async () => {
		addRun("2026-12-24");
		expect(await checkCronHealth(db.d1, at)).toMatchObject({ ok: true, status: "ok" });
	});

	it("직전 판정일이 빠졌으면 실패", async () => {
		addRun("2026-12-23");
		expect(await checkCronHealth(db.d1, at)).toEqual({ ok: false, status: "judge_missing", expected: "2026-12-24" });
	});

	it("D1 이 안 되면 실패", async () => {
		db.sql.exec("DROP TABLE cron_runs");
		expect(await checkCronHealth(db.d1, at)).toMatchObject({ ok: false, status: "db_unavailable" });
	});

	it("HTTP: 실패면 503", async () => {
		addRun("2026-12-23");
		const res = await handleCronHealth({ DB: db.d1 } as never, at);
		expect(res.status).toBe(503);
	});
});

describe("handleHealth", () => {
	it("D1 이 답하면 200", async () => {
		const res = await handleHealth({ DB: db.d1 } as never, kst(12, 25, 12));
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ ok: true, judgeDate: "2026-12-25" });
	});

	it("D1 이 안 되면 503", async () => {
		const broken = { prepare: () => ({ first: () => Promise.reject(new Error("D1 down")) }) };
		const res = await handleHealth({ DB: broken } as never);
		expect(res.status).toBe(503);
		expect(await res.json()).toEqual({ ok: false, error: "db_unavailable" });
	});
});

describe("HEAD 요청(UptimeRobot 무료는 HEAD 로 확인)", () => {
	const call = (path: string, method: string) =>
		handleApi(new Request(`https://x${path}`, { method }), { DB: db.d1 } as never, new URL(`https://x${path}`));

	it("/api/health HEAD 는 GET 과 같은 상태 코드, 본문 없음", async () => {
		const res = await call("/api/health", "HEAD");
		expect(res.status).toBe(200);
		expect(await res.text()).toBe("");
	});

	it("/api/health/cron HEAD 도 실패면 503", async () => {
		addRun("2026-12-01");
		const res = await call("/api/health/cron", "HEAD");
		expect(res.status).toBe(503);
		expect(await res.text()).toBe("");
	});

	it("GET 은 그대로 본문을 준다", async () => {
		const res = await call("/api/health", "GET");
		expect((await res.json()) as object).toMatchObject({ ok: true });
	});
});
