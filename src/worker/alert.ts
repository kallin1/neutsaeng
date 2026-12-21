// cron 실패를 디스코드 웹훅으로 알린다.
// 알림이 실패해도 cron 의 원래 에러를 가리지 않도록, 이 파일의 함수는 throw 하지 않는다.
// 사전 생성은 하루 540번 돌아서, 같은 작업의 같은 에러는 ALERT_WINDOW_MS 에 한 번만 보낸다(migrations/0006_cron_alerts.sql).

export type CronJob = "judge" | "pregen" | "monitor";

const JOB_LABEL: Record<CronJob, string> = {
	judge: "판정 확정",
	pregen: "문구 사전 생성",
	monitor: "감시",
};

/** 같은 에러를 다시 보내기까지 기다리는 시간. 판정 확정(하루 1번)은 사실상 묶이지 않는다. */
export const ALERT_WINDOW_MS = 60 * 60_000;
const WEBHOOK_TIMEOUT_MS = 5_000;
const MAX_SIGNATURE_CHARS = 200;
/** 디스코드 embed 설명 상한(4096)보다 넉넉히 작게. 긴 스택 대신 첫 메시지만 보낸다. */
const MAX_MESSAGE_CHARS = 500;

export interface CronFailure {
	job: CronJob;
	/** 그 실행이 다루던 판정일 */
	judgeDate: string;
	/** 예약 시각(epoch ms) */
	scheduledTime: number;
	error: unknown;
}

/** 에러를 "이름: 메시지" 한 줄로. 사용자 입력이 섞일 수 있는 cause·스택은 넣지 않는다. */
export function describeError(error: unknown): string {
	const text = error instanceof Error ? `${error.name}: ${error.message}` : `NonError: ${String(error)}`;
	return text.length > MAX_MESSAGE_CHARS ? `${text.slice(0, MAX_MESSAGE_CHARS)}…` : text;
}

/** 같은 에러로 묶을 열쇠. 사용자 ID·시각·개수처럼 실행마다 바뀌는 숫자는 지운다. */
export function errorSignature(error: unknown): string {
	return describeError(error).replace(/\d+/g, "#").slice(0, MAX_SIGNATURE_CHARS);
}

/**
 * 실패를 알린다. 같은 (작업, 에러)를 ALERT_WINDOW_MS 안에 이미 보냈으면 횟수만 세고 보내지 않는다.
 * 웹훅 URL 이 없으면(로컬) DB 도 건드리지 않는다. 보냈으면 true.
 */
export async function notifyCronFailure(
	db: D1Database,
	webhookUrl: string | undefined,
	failure: CronFailure,
	fetchFn: typeof fetch = fetch,
): Promise<boolean> {
	if (!isWebhookUrl(webhookUrl)) return false;
	const signature = errorSignature(failure.error);
	const slot = await claimAlertSlot(db, failure.job, signature, failure.scheduledTime).catch((e: unknown) => {
		// D1 자체가 죽은 경우. isolate 메모리로라도 묶어 도배를 줄인다.
		console.warn(JSON.stringify({ event: "cron.alert_dedupe_failed", job: failure.job, error: describeError(e) }));
		return claimAlertSlotInMemory(failure.job, signature, failure.scheduledTime);
	});
	if (!slot.send) return false;
	return sendCronAlert(webhookUrl, failure, slot.suppressedBefore, fetchFn);
}

interface AlertSlot {
	send: boolean;
	/** 직전 알림 뒤 묶여서 안 보낸 횟수(보낼 때만 의미 있음) */
	suppressedBefore: number;
}

async function claimAlertSlot(db: D1Database, job: CronJob, signature: string, at: number): Promise<AlertSlot> {
	const prev = await db
		.prepare("SELECT suppressed FROM cron_alerts WHERE job = ? AND signature = ?")
		.bind(job, signature)
		.first<{ suppressed: number }>();
	// 시간이 지났을 때만 보낸 시각을 바꾸는 한 문장이라, 실행이 겹쳐도 한쪽만 보낸다.
	const claimed = await db
		.prepare(
			`INSERT INTO cron_alerts (job, signature, sent_at, suppressed) VALUES (?1, ?2, ?3, 0)
			 ON CONFLICT(job, signature) DO UPDATE SET sent_at = excluded.sent_at, suppressed = 0
			 WHERE cron_alerts.sent_at <= ?4
			 RETURNING sent_at`,
		)
		.bind(job, signature, at, at - ALERT_WINDOW_MS)
		.first<{ sent_at: number }>();
	if (claimed) return { send: true, suppressedBefore: prev?.suppressed ?? 0 };
	await db
		.prepare("UPDATE cron_alerts SET suppressed = suppressed + 1 WHERE job = ? AND signature = ?")
		.bind(job, signature)
		.run();
	return { send: false, suppressedBefore: 0 };
}

const sentInMemory = new Map<string, { sentAt: number; suppressed: number }>();

function claimAlertSlotInMemory(job: CronJob, signature: string, at: number): AlertSlot {
	const key = `${job}\n${signature}`;
	const prev = sentInMemory.get(key);
	if (prev && at - prev.sentAt < ALERT_WINDOW_MS) {
		prev.suppressed += 1;
		return { send: false, suppressedBefore: 0 };
	}
	sentInMemory.set(key, { sentAt: at, suppressed: 0 });
	return { send: true, suppressedBefore: prev?.suppressed ?? 0 };
}

/** 테스트 전용: isolate 메모리에 남은 묶음 기록을 지운다. */
export function clearAlertMemory(): void {
	sentInMemory.clear();
}

export function isWebhookUrl(url: string | undefined): url is string {
	return url?.startsWith("https://") ?? false;
}

async function sendCronAlert(
	webhookUrl: string,
	failure: CronFailure,
	suppressedBefore: number,
	fetchFn: typeof fetch,
): Promise<boolean> {
	return postDiscord(webhookUrl, alertPayload(failure, suppressedBefore), `cron.${failure.job}`, fetchFn);
}

/** 디스코드 웹훅으로 보낸다. throw 하지 않고, 실패하면 로그를 남기고 false. what 은 로그용 이름. */
export async function postDiscord(webhookUrl: string, payload: unknown, what: string, fetchFn: typeof fetch = fetch): Promise<boolean> {
	try {
		const res = await fetchFn(webhookUrl, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(payload),
			signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
		});
		if (!res.ok) {
			console.warn(JSON.stringify({ event: "alert.send_failed", what, status: res.status }));
			return false;
		}
		return true;
	} catch (e) {
		console.warn(JSON.stringify({ event: "alert.send_failed", what, error: describeError(e) }));
		return false;
	}
}

function alertPayload(failure: CronFailure, suppressedBefore: number) {
	const fields = [
		{ name: "작업", value: `${JOB_LABEL[failure.job]} (${failure.job})`, inline: true },
		{ name: "판정일", value: failure.judgeDate, inline: true },
	];
	if (suppressedBefore > 0) {
		fields.push({ name: "묶인 알림", value: `직전 알림 뒤 같은 에러 ${suppressedBefore}번 더`, inline: false });
	}
	return {
		// 에러 메시지에 @everyone 같은 글자가 있어도 멘션이 울리지 않게.
		allowed_mentions: { parse: [] },
		embeds: [
			{
				title: `cron 실패: ${JOB_LABEL[failure.job]}`,
				description: "```\n" + describeError(failure.error).replaceAll("```", "'''") + "\n```",
				color: 0xe5484d,
				fields,
				footer: { text: `같은 에러는 ${ALERT_WINDOW_MS / 60_000}분에 한 번만 알려요` },
				timestamp: new Date(failure.scheduledTime).toISOString(),
			},
		],
	};
}
