// cron 실패를 디스코드 웹훅으로 알린다.
// 알림이 실패해도 cron 의 원래 에러를 가리지 않도록, 이 파일의 함수는 throw 하지 않는다.

export type CronJob = "judge" | "pregen";

const JOB_LABEL: Record<CronJob, string> = {
	judge: "판정 확정",
	pregen: "문구 사전 생성",
};

const WEBHOOK_TIMEOUT_MS = 5_000;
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

/** 웹훅 URL 이 없으면(로컬) 보내지 않는다. 보냈으면 true. */
export async function sendCronAlert(
	webhookUrl: string | undefined,
	failure: CronFailure,
	fetchFn: typeof fetch = fetch,
): Promise<boolean> {
	if (!webhookUrl?.startsWith("https://")) return false;
	try {
		const res = await fetchFn(webhookUrl, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(alertPayload(failure)),
			signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
		});
		if (!res.ok) {
			console.warn(JSON.stringify({ event: "cron.alert_failed", job: failure.job, status: res.status }));
			return false;
		}
		return true;
	} catch (e) {
		console.warn(JSON.stringify({ event: "cron.alert_failed", job: failure.job, error: describeError(e) }));
		return false;
	}
}

function alertPayload(failure: CronFailure) {
	return {
		// 에러 메시지에 @everyone 같은 글자가 있어도 멘션이 울리지 않게.
		allowed_mentions: { parse: [] },
		embeds: [
			{
				title: `cron 실패: ${JOB_LABEL[failure.job]}`,
				description: "```\n" + describeError(failure.error).replaceAll("```", "'''") + "\n```",
				color: 0xe5484d,
				fields: [
					{ name: "작업", value: `${JOB_LABEL[failure.job]} (${failure.job})`, inline: true },
					{ name: "판정일", value: failure.judgeDate, inline: true },
				],
				timestamp: new Date(failure.scheduledTime).toISOString(),
			},
		],
	};
}
