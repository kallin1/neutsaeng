/**
 * 칭찬을 열 때 화면 아래 양쪽에서 쏘아 올려 떨어지는 컨페티(canvas-confetti).
 * 첫 화면 용량에 넣지 않으려고 처음 쓸 때 받는다.
 */
const load = () => import("canvas-confetti").then((m) => m.default);

const TOKEN_COLORS = ["--accent", "--pink", "--orange", "--flame"];

/** 카드가 열릴 수 있게 되면 미리 받아 둔다(누른 순간 바로 터지게) */
export function preloadConfetti(): void {
	void load().catch(() => undefined);
}

export async function fireConfetti(): Promise<void> {
	try {
		const confetti = await load();
		// 캔버스는 CSS 변수를 못 읽어서 토큰 값을 꺼내 넘긴다
		const style = getComputedStyle(document.documentElement);
		const colors = TOKEN_COLORS.map((name) => style.getPropertyValue(name).trim());
		const shot = { particleCount: 70, spread: 60, startVelocity: 70, gravity: 1.1, ticks: 250, colors, zIndex: 10 };
		void confetti({ ...shot, angle: 65, origin: { x: 0, y: 1 } });
		void confetti({ ...shot, angle: 115, origin: { x: 1, y: 1 } });
	} catch {
		// 못 받아도 공개는 그대로 된다
	}
}
