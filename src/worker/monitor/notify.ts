// 감시 알림 보내기. 같은 알림은 울리는 동안 RESEND_MINUTES(알림별로 다를 수 있음)마다 한 번, 회복되면 한 번 보낸다.
// 상태는 monitor_alerts(migrations/0008_monitoring.sql). 보내기에 실패하면 상태를 안 바꿔 다음 실행이 다시 보낸다.

import { describeError, isWebhookUrl, postDiscord } from "../alert.ts";
import { RESEND_MINUTES, RESEND_MINUTES_BY_ALERT } from "./config.ts";
import type { AlertCheck } from "./evaluate.ts";

interface AlertRow {
	key: string;
	firing: number;
	since: number;
	last_sent_at: number;
}

export type AlertEvent = { check: AlertCheck; kind: "firing" | "repeat" | "resolved"; since: number };

/** 이전 상태와 이번 판단을 비교해 보낼 것을 고른다(순수 함수). */
export function alertEvents(checks: readonly AlertCheck[], prev: ReadonlyMap<string, AlertRow>, now: number): AlertEvent[] {
	const events: AlertEvent[] = [];
	for (const check of checks) {
		const p = prev.get(check.key);
		const wasFiring = p?.firing === 1;
		if (check.firing && !wasFiring) events.push({ check, kind: "firing", since: now });
		else if (check.firing && p && now - p.last_sent_at >= resendMinutes(check.key) * 60_000) {
			events.push({ check, kind: "repeat", since: p.since });
		} else if (!check.firing && wasFiring && p) events.push({ check, kind: "resolved", since: p.since });
	}
	return events;
}

function resendMinutes(key: string): number {
	return RESEND_MINUTES_BY_ALERT[key] ?? RESEND_MINUTES;
}

export interface DeployInfo {
	/** 배포 버전 ID */
	id?: string;
	/** 배포 시각(epoch ms) */
	at?: number;
}

/** 디스코드 메시지 하나에 embed 는 10개까지 */
const MAX_EMBEDS = 10;

export async function syncAlerts(
	db: D1Database,
	webhookUrl: string | undefined,
	checks: readonly AlertCheck[],
	now: number,
	deploy: DeployInfo,
	fetchFn: typeof fetch = fetch,
): Promise<AlertEvent[]> {
	const { results } = await db.prepare("SELECT key, firing, since, last_sent_at FROM monitor_alerts").all<AlertRow>();
	const prev = new Map(results.map((r) => [r.key, r]));
	const events = alertEvents(checks, prev, now);
	if (events.length === 0) return [];

	for (const e of events) {
		console.log(JSON.stringify({ event: "monitor.alert", key: e.check.key, kind: e.kind, detail: e.check.detail }));
	}
	// 웹훅이 없으면(로컬) 로그만 남기고 상태는 안 바꾼다.
	if (!isWebhookUrl(webhookUrl)) return events;

	const sent = await postDiscord(webhookUrl, alertPayload(events, now, deploy), "monitor.alerts", fetchFn);
	if (!sent) return [];

	await db.batch(
		events.map((e) =>
			db
				.prepare(
					`INSERT INTO monitor_alerts (key, firing, since, last_sent_at) VALUES (?1, ?2, ?3, ?4)
					 ON CONFLICT(key) DO UPDATE SET firing = excluded.firing, since = excluded.since, last_sent_at = excluded.last_sent_at`,
				)
				.bind(e.check.key, e.kind === "resolved" ? 0 : 1, e.kind === "resolved" ? now : e.since, now),
		),
	);
	return events;
}

const COLOR = { firing: 0xe5484d, repeat: 0xf76b15, resolved: 0x30a46c } as const;

export function alertPayload(events: readonly AlertEvent[], now: number, deploy: DeployInfo) {
	const deployLine = deployText(deploy, now);
	return {
		allowed_mentions: { parse: [] },
		embeds: events.slice(0, MAX_EMBEDS).map((e) => {
			const minutes = Math.round((now - e.since) / 60_000);
			const head =
				e.kind === "firing" ? "🚨 울림" : e.kind === "repeat" ? `🔁 계속 울림 (${minutes}분째)` : `✅ 회복 (${minutes}분 동안 울림)`;
			const lines = e.kind === "resolved" ? [] : [...e.check.detail, "", `할 일: ${e.check.action}`, deployLine];
			return {
				title: `${head} · ${e.check.title}`,
				description: lines.join("\n").replaceAll("```", "'''").slice(0, 3_500) || undefined,
				color: COLOR[e.kind],
				timestamp: new Date(now).toISOString(),
			};
		}),
	};
}

/** "배포 직후면 롤백" 판단을 돕는다. */
function deployText(deploy: DeployInfo, now: number): string {
	if (!deploy.id) return "마지막 배포: 알 수 없음";
	const ago = deploy.at ? `${Math.max(0, Math.round((now - deploy.at) / 60_000))}분 전` : "시각 모름";
	return `마지막 배포: ${ago} (버전 ${deploy.id.slice(0, 8)})`;
}

/** WorkerVersionMetadata 의 timestamp(문자열) → epoch ms */
export function deployInfoOf(meta: WorkerVersionMetadata | undefined): DeployInfo {
	if (!meta?.id) return {};
	const at = meta.timestamp ? Date.parse(meta.timestamp) : Number.NaN;
	return Number.isFinite(at) ? { id: meta.id, at } : { id: meta.id };
}

export { describeError };
