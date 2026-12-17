import { useEffect, useState } from "react";

type Health = { ok: true; judgeDate: string };

type State =
	| { status: "loading" }
	| { status: "ok"; judgeDate: string }
	| { status: "error"; message: string };

export function App() {
	const [state, setState] = useState<State>({ status: "loading" });

	useEffect(() => {
		const controller = new AbortController();
		fetch("/api/health", { signal: controller.signal })
			.then(async (res) => {
				if (!res.ok) throw new Error(`HTTP ${res.status}`);
				const data = (await res.json()) as Health;
				setState({ status: "ok", judgeDate: data.judgeDate });
			})
			.catch((err: unknown) => {
				if (controller.signal.aborted) return;
				setState({ status: "error", message: err instanceof Error ? err.message : String(err) });
			});
		return () => controller.abort();
	}, []);

	return (
		<main className="app">
			<h1>늦생</h1>
			{state.status === "loading" && <p>API 확인 중…</p>}
			{state.status === "ok" && <p>API 연결됨 · 오늘 판정일 {state.judgeDate}</p>}
			{state.status === "error" && <p role="alert">API 연결 실패 ({state.message})</p>}
		</main>
	);
}
