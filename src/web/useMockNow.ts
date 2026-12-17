import { useEffect, useState } from "react";

/**
 * 예시 시계: 주어진 시각에서 출발해 실제로 흐른 시간만큼 간다(1초마다 갱신).
 * 실제 시각 대신 시안의 고정 시각으로 화면을 보여주기 위한 것.
 */
export function useMockNow(start: Date): Date {
	const startMs = start.getTime();
	const [now, setNow] = useState(() => new Date(startMs));
	useEffect(() => {
		const mountedAt = Date.now();
		setNow(new Date(startMs));
		const id = window.setInterval(() => setNow(new Date(startMs + (Date.now() - mountedAt))), 1000);
		return () => window.clearInterval(id);
	}, [startMs]);
	return now;
}
