// 접속해서 홈이 보일 때까지 걸린 시간을 잰다. 서버 지표에는 요청 하나의 처리 시간만 남아,
// 요청이 차례로 이어져 생기는 대기와 네트워크 왕복이 보이지 않아서다.
// 누구인지 알 수 있는 값은 보내지 않는다(시간, 세션 갱신 여부, 요청 수만).

import { sendReport } from "./beacon.ts";

const ENDPOINT = "/api/home-timing";

export interface HomeTiming {
	/** 문서를 받기 시작한 때부터 홈 데이터가 화면에 그려진 때까지(ms) */
	ms: number;
	/** refreshed: 액세스 토큰이 만료돼 세션을 갱신하고 들어옴 */
	session: "valid" | "refreshed";
	/** 그때까지 보낸 /api, /auth 요청 수 */
	requests: number;
}

const sent: string[] = [];
let refreshed = false;

/** 접속 요청(/auth/entry)이 서버에서 세션을 갱신했을 때 부른다. */
export function noteRefreshed(): void {
	refreshed = true;
}

/** 세션 API(session.ts)가 요청을 보낼 때마다 부른다. Resource Timing 에는 본문을 읽지 않은 응답(401, 갱신)이 남지 않아 직접 센다. */
export function noteRequest(path: string): void {
	if (measurable) sent.push(path);
}

/** fetchStart 부터 세어 소셜 로그인에서 돌아오는 리다이렉트 시간은 뺀다. */
export function homeTimingOf(paths: readonly string[], refreshed: boolean, fetchStart: number, readyAt: number): HomeTiming {
	return {
		ms: Math.round(readyAt - fetchStart),
		session: refreshed || paths.includes("/auth/refresh") ? "refreshed" : "valid",
		requests: paths.length,
	};
}

let measurable = false;

/** 앱이 시작할 때 한 번 부른다. 다른 화면을 보다 온 홈과, 가려져 있던 탭은 재지 않는다. */
export function watchHomeTiming(): void {
	// 로그인한 사람이 첫 화면(/)으로 들어오면 홈으로 옮겨지므로 같이 잰다.
	measurable = (location.pathname === "/" || location.pathname === "/home") && document.visibilityState === "visible";
	document.addEventListener("visibilitychange", () => (measurable = false), { once: true });
}

/** 홈 데이터가 화면에 들어간 뒤 부른다. 문서마다 한 번만 보낸다. */
export function reportHomeReady(): void {
	if (!measurable) return;
	requestAnimationFrame(() => {
		if (!measurable) return;
		measurable = false;
		const readyAt = performance.now();
		const [nav] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
		sendReport(ENDPOINT, homeTimingOf(sent, refreshed, nav?.fetchStart ?? 0, readyAt));
	});
}
