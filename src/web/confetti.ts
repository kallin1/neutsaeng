/**
 * 칭찬을 열 때 화면 아래 양쪽에서 쏘아 올려 떨어지는 컨페티(canvas-confetti).
 * 첫 화면 용량에 넣지 않으려고 처음 쓸 때 받는다.
 */
const load = () => import("canvas-confetti").then((m) => m.default);

const TOKEN_COLORS = ["--accent", "--pink", "--orange", "--sub"];

/** 카드가 열릴 수 있게 되면 미리 받아 둔다(누른 순간 바로 터지게) */
export function preloadConfetti(): void {
	void load().catch(() => undefined);
}

let firing = new AbortController();

/** 날리던 컨페티를 지우고, 받는 중이거나 예약한 것도 취소한다. 다음에 쏘는 것에는 영향이 없다 */
export function stopConfetti(): void {
	firing.abort();
	firing = new AbortController();
}

export async function fireConfetti(delayMs = 0): Promise<void> {
	const { signal } = firing;
	try {
		const [confetti] = await Promise.all([load(), new Promise((resolve) => setTimeout(resolve, delayMs))]);
		if (signal.aborted) return;
		signal.addEventListener("abort", () => confetti.reset(), { once: true });
		// 캔버스는 CSS 변수를 못 읽어서 토큰 값을 꺼내 넘긴다
		const style = getComputedStyle(document.documentElement);
		const colors = TOKEN_COLORS.map((name) => style.getPropertyValue(name).trim());
		// zIndex: 팝업 막(60) 위, 토스트(90) 아래
		const shot = { particleCount: 70, spread: 60, startVelocity: 70, gravity: 1.1, ticks: 250, colors, zIndex: 70 };
		void confetti({ ...shot, angle: 65, origin: { x: 0, y: 1 } });
		void confetti({ ...shot, angle: 115, origin: { x: 1, y: 1 } });
	} catch {
		// 못 받아도 공개는 그대로 된다
	}
}
