/** 응답이 필요 없는 보고를 보낸다. 화면을 떠나는 중에도 나가고, 실패해도 화면에 영향을 주지 않는다. */
export function sendReport(endpoint: string, report: unknown): void {
	const body = JSON.stringify(report);
	try {
		if (navigator.sendBeacon?.(endpoint, new Blob([body], { type: "application/json" }))) return;
		void fetch(endpoint, { method: "POST", body, keepalive: true, headers: { "content-type": "application/json" } }).catch(
			() => undefined,
		);
	} catch {
		// 보고 실패는 화면에 영향을 주지 않는다.
	}
}
