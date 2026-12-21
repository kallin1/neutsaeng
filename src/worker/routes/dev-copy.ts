// 로컬 개발용(/api/dev/*): 아직 없는 목표 등록·체크·판정 단계를 개발용 사용자로 대신 채운다.
// 문구 자체는 배포용 /api/copy 로 받는다. APP_ORIGIN 이 localhost 일 때만 열리고, 운영에서는 404.
// TODO: /api/goal·/api/check·판정 cron 이 생기면 화면은 그걸 쓰고, 이 파일은 지운다.

import { addDays, daysBetween, judgeDateOf, SEASON_LAST_DAY } from "../../shared/day.ts";
import { getCopy } from "../ai/copy.ts";
import { aiDepsFromEnv } from "../ai/deps.ts";
import { runPregen } from "../ai/pregen.ts";
import { touchLastSeen } from "../ai/store.ts";
import type { AppEnv } from "../env.ts";
import { json, notFound } from "../http.ts";
import { DEV_USER_ID, isLocalDev } from "../session.ts";
import { createShareLinkStmt } from "./share.ts";

const MAX_GOAL = 20;
const MAX_NOTE = 40;

export async function handleDevCopy(request: Request, env: AppEnv, url: URL): Promise<Response> {
	if (!isLocalDev(env)) return notFound();
	const now = new Date();
	const today = judgeDateOf(now);
	const deps = aiDepsFromEnv(env, now);
	const db = env.DB;
	const route = `${request.method} ${url.pathname}`;

	switch (route) {
		// 오늘 체크(한 줄 기록 선택) — /api/check 대신
		case "POST /api/dev/check": {
			const body = await readBody(request);
			const goal = text(body.goal, MAX_GOAL);
			if (!goal) return json({ ok: false, error: "goal_required" }, { status: 400 });
			const note = text(body.note, MAX_NOTE);
			await ensureDevUser(db, goal, today, now);
			await db
				.prepare("INSERT OR IGNORE INTO checks (user_id, judge_date, checked_at, note) VALUES (?, ?, ?, ?)")
				.bind(DEV_USER_ID, today, now.getTime(), note)
				.run();
			return json({ ok: true, judgeDate: today });
		}

		// 어제 체크 안 해서 실패로 확정 — 판정 cron 대신
		case "POST /api/dev/fail-yesterday": {
			const body = await readBody(request);
			const goal = text(body.goal, MAX_GOAL);
			if (!goal) return json({ ok: false, error: "goal_required" }, { status: 400 });
			const yesterday = addDays(today, -1);
			await ensureDevUser(db, goal, yesterday, now);
			await db.batch([
				db.prepare("DELETE FROM checks WHERE user_id = ? AND judge_date = ?").bind(DEV_USER_ID, yesterday),
				db
					.prepare("INSERT OR REPLACE INTO judgments (user_id, judge_date, success) VALUES (?, ?, 0)")
					.bind(DEV_USER_ID, yesterday),
			]);
			return json({ ok: true, judgeDate: yesterday });
		}

		// 사전 생성 1회 실행(cron 대신). 개발용 사용자를 오늘 대상으로 만든 뒤 돌린다.
		case "POST /api/dev/pregen": {
			const body = await readBody(request);
			const goal = text(body.goal, MAX_GOAL);
			if (goal) await ensureDevUser(db, goal, today, now);
			return json({ ok: true, judgeDate: today, metrics: await runPregen(deps), status: await devStatus(db, today) });
		}

		// 오늘 칭찬을 정한 스타일로 다시 만든다(프롬프트 확인용). body { style: "note" | "meme" }
		// 한 줄 기록을 남긴 오늘 체크가 있어야 한다. 저장된 오늘 문구는 지우고 새로 만든다.
		case "POST /api/dev/regen": {
			const body = await readBody(request);
			if (body.style !== "note" && body.style !== "meme") return json({ ok: false, error: "bad_style" }, { status: 400 });
			const check = await db
				.prepare("SELECT note FROM checks WHERE user_id = ? AND judge_date = ?")
				.bind(DEV_USER_ID, today)
				.first<{ note: string | null }>();
			if (!check?.note) return json({ ok: false, error: "no_note_check" }, { status: 400 });
			await db.prepare("DELETE FROM copies WHERE user_id = ? AND judge_date = ?").bind(DEV_USER_ID, today).run();
			const copy = await getCopy(deps, DEV_USER_ID, today, { praiseStyle: body.style });
			return json({ ok: true, judgeDate: today, copy });
		}

		// 오늘·어제 상태(사전 생성 상태, 보여준 문구 출처, AI 호출 수)
		case "GET /api/dev/status":
			return json({ ok: true, judgeDate: today, aiEnabled: deps.aiEnabled, status: await devStatus(db, today) });

		// 개발용 사용자 기록 전부 지우기
		case "POST /api/dev/reset":
			await db.batch(
				["copies", "pregen_copies", "checks", "judgments", "last_seen", "goals"].map((t) =>
					db.prepare(`DELETE FROM ${t} WHERE user_id = ?`).bind(DEV_USER_ID),
				),
			);
			return json({ ok: true });
	}
	return notFound();
}

/** 개발용 사용자·목표·공유 링크를 만든다. 목표 시작일은 startDate 보다 늦지 않게(이미 더 이르면 그대로). */
async function ensureDevUser(db: D1Database, goal: string, startDate: string, now: Date): Promise<void> {
	const at = now.getTime();
	await db.batch([
		db
			.prepare("INSERT OR IGNORE INTO users (id, display_name, created_at) VALUES (?, '개발', ?)")
			.bind(DEV_USER_ID, at),
		db
			.prepare(
				`INSERT INTO goals (user_id, text, start_date, end_date, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
				 ON CONFLICT(user_id) DO UPDATE SET
				   text = excluded.text,
				   start_date = MIN(goals.start_date, excluded.start_date),
				   updated_at = excluded.updated_at`,
			)
			.bind(DEV_USER_ID, goal, startDate, endDateFor(startDate), at, at),
		createShareLinkStmt(db, DEV_USER_ID, at),
	]);
	await touchLastSeen(db, DEV_USER_ID, judgeDateOf(now));
}

/** 시즌이 끝난 뒤(1/1 이후)에도 로컬 시험이 되게 끝 날짜를 시작일 이후로 둔다. */
function endDateFor(startDate: string): string {
	return daysBetween(startDate, SEASON_LAST_DAY) >= 0 ? SEASON_LAST_DAY : addDays(startDate, 1);
}

async function devStatus(db: D1Database, today: string) {
	const [pregen, copies, usage] = await db.batch<Record<string, unknown>>([
		db
			.prepare("SELECT judge_date, status, attempts FROM pregen_copies WHERE user_id = ? ORDER BY judge_date DESC LIMIT 2")
			.bind(DEV_USER_ID),
		db
			.prepare("SELECT judge_date, kind, source, reason, style FROM copies WHERE user_id = ? ORDER BY judge_date DESC LIMIT 2")
			.bind(DEV_USER_ID),
		db.prepare("SELECT calls FROM ai_usage WHERE judge_date = ?").bind(today),
	]);
	return {
		pregen: pregen?.results ?? [],
		copies: copies?.results ?? [],
		aiCallsToday: (usage?.results[0]?.calls as number | undefined) ?? 0,
	};
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
	try {
		const v: unknown = await request.json();
		return typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};
	} catch {
		return {};
	}
}

function text(v: unknown, max: number): string | null {
	if (typeof v !== "string") return null;
	const t = v.trim();
	return t.length === 0 ? null : [...t].slice(0, max).join("");
}
