// 브라우저 오류를 서버에 센다(감시 알림 10). 서버 지표로는 화면 오류가 보이지 않아서다.
// 메시지는 보내지 않는다(화면의 목표·이름이 섞일 수 있음). 오류 이름·발생 위치·화면 경로만.
// 한 페이지에서 몇 번만 보내 오류가 반복돼도 요청이 쏟아지지 않게 한다.

const ENDPOINT = "/api/client-error";
const MAX_REPORTS_PER_PAGE = 5;
let sent = 0;

export interface ErrorReport {
	route: string;
	name: string;
	where: string;
}

/** 전역 오류·처리 안 된 Promise 거부를 보고한다. main.tsx 에서 한 번 부른다. */
export function installErrorReporting(): void {
	window.addEventListener("error", (e) => {
		reportError(e.error ?? e.message, e.filename ? `${e.filename}:${e.lineno}:${e.colno}` : undefined);
	});
	window.addEventListener("unhandledrejection", (e) => reportError(e.reason));
}

/** React 렌더링 오류(createRoot 의 onCaughtError·onUncaughtError)도 여기로 보낸다. */
export function reportError(error: unknown, where?: string): void {
	if (sent >= MAX_REPORTS_PER_PAGE) return;
	sent += 1;
	send(toReport(error, where, location.pathname));
}

export function toReport(error: unknown, where: string | undefined, route: string): ErrorReport {
	return {
		route,
		name: error instanceof Error ? error.name : "NonError",
		where: where ?? firstStackFrame(error),
	};
}

/** 스택의 첫 "파일:줄:칸". 서버가 파일 이름만 남기고 주소는 지운다. */
function firstStackFrame(error: unknown): string {
	const stack = error instanceof Error ? (error.stack ?? "") : "";
	return /([^\s()]+\.(?:js|mjs|tsx?):\d+(?::\d+)?)/.exec(stack)?.[1] ?? "unknown";
}

function send(report: ErrorReport): void {
	const body = JSON.stringify(report);
	try {
		if (navigator.sendBeacon?.(ENDPOINT, new Blob([body], { type: "application/json" }))) return;
		void fetch(ENDPOINT, { method: "POST", body, keepalive: true, headers: { "content-type": "application/json" } }).catch(
			() => undefined,
		);
	} catch {
		// 보고 실패는 화면에 영향을 주지 않는다.
	}
}
