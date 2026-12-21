import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestD1, type TestD1 } from "../ai/d1-sqlite.test-helper.ts";
import type { AlertCheck } from "./evaluate.ts";
import { alertEvents, deployInfoOf, syncAlerts } from "./notify.ts";

const WEBHOOK = "https://discord.test/api/webhooks/1/abc";
const MIN = 60_000;
const check = (firing: boolean): AlertCheck => ({ key: "http_5xx", firing, title: "4 5xx 증가", detail: ["숫자"], action: "롤백" });
const row = (firing: 0 | 1, since: number, last: number) => new Map([["http_5xx", { key: "http_5xx", firing, since, last_sent_at: last }]]);

describe("alertEvents", () => {
	it("처음 울리면 보낸다", () => {
		expect(alertEvents([check(true)], new Map(), 0).map((e) => e.kind)).toEqual(["firing"]);
	});
	it("울리는 중이면 30분 지나야 다시 보낸다", () => {
		expect(alertEvents([check(true)], row(1, 0, 0), 29 * MIN)).toEqual([]);
		expect(alertEvents([check(true)], row(1, 0, 0), 30 * MIN).map((e) => e.kind)).toEqual(["repeat"]);
	});
	it("하루 내내 울리는 알림(Worker 한도)은 6시간마다만 다시 보낸다", () => {
		const quota: AlertCheck = { ...check(true), key: "worker_quota" };
		const prev = new Map([["worker_quota", { key: "worker_quota", firing: 1, since: 0, last_sent_at: 0 }]]);
		expect(alertEvents([quota], prev, 5 * 60 * MIN)).toEqual([]);
		expect(alertEvents([quota], prev, 6 * 60 * MIN).map((e) => e.kind)).toEqual(["repeat"]);
	});
	it("회복되면 한 번 보내고, 정상인 동안은 안 보낸다", () => {
		expect(alertEvents([check(false)], row(1, 0, 0), MIN).map((e) => e.kind)).toEqual(["resolved"]);
		expect(alertEvents([check(false)], row(0, 0, 0), MIN)).toEqual([]);
		expect(alertEvents([check(false)], new Map(), MIN)).toEqual([]);
	});
});

describe("syncAlerts", () => {
	let db: TestD1;
	beforeEach(() => {
		db = createTestD1();
	});
	const state = () => db.sql.prepare("SELECT key, firing, since, last_sent_at FROM monitor_alerts").all().map((r) => ({ ...r }));

	it("보내고 상태를 남긴다. 다음 실행에서는 다시 안 보낸다", async () => {
		const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
		await syncAlerts(db.d1, WEBHOOK, [check(true)], 1_000, { id: "abcdef1234", at: 1_000 - 5 * MIN }, fetchMock);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		const body = JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body));
		expect(body.embeds[0].title).toBe("🚨 울림 · 4 5xx 증가");
		expect(body.embeds[0].description).toContain("할 일: 롤백");
		expect(body.embeds[0].description).toContain("마지막 배포: 5분 전 (버전 abcdef12)");
		expect(body.allowed_mentions).toEqual({ parse: [] });
		expect(state()).toEqual([{ key: "http_5xx", firing: 1, since: 1_000, last_sent_at: 1_000 }]);

		await syncAlerts(db.d1, WEBHOOK, [check(true)], 1_000 + 10 * MIN, {}, fetchMock);
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it("보내기에 실패하면 상태를 안 바꿔 다음 실행이 다시 보낸다", async () => {
		const fail = vi.fn(async () => new Response(null, { status: 500 }));
		await syncAlerts(db.d1, WEBHOOK, [check(true)], 1_000, {}, fail);
		expect(state()).toEqual([]);
	});

	it("웹훅이 없으면(로컬) 보내지도 상태를 남기지도 않는다", async () => {
		const fetchMock = vi.fn();
		const events = await syncAlerts(db.d1, undefined, [check(true)], 1_000, {}, fetchMock);
		expect(events).toHaveLength(1);
		expect(fetchMock).not.toHaveBeenCalled();
		expect(state()).toEqual([]);
	});
});

it("deployInfoOf: 배포 시각 문자열을 epoch ms 로", () => {
	expect(deployInfoOf({ id: "v1", tag: "", timestamp: "2026-12-24T00:00:00Z" })).toEqual({
		id: "v1",
		at: Date.UTC(2026, 11, 24),
	});
	expect(deployInfoOf(undefined)).toEqual({});
});
