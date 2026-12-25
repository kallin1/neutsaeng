/**
 * 상단 바의 ← 가 갈 곳. 이 탭에서 지나온 화면 주소를 기록 순서대로 기억한다.
 * location.key 는 로그인 화면으로 바로 넘겨진 첫 화면에서도 바뀌어, 돌아갈 화면이 있는지는 기록 순서로 본다.
 */
const visited = new Map<number, string>();

/** 라우터가 history.state 에 적어 두는 기록 순서. 새로 열거나 로그인하고 돌아오면 0 부터 */
export function historyIndex(state: unknown = window.history.state): number {
	const idx = (state as { idx?: unknown } | null)?.idx;
	return typeof idx === "number" ? idx : 0;
}

export function rememberPath(path: string, index = historyIndex()): void {
	visited.set(index, path);
}

/** 바로 앞 화면 주소. 새로고침했으면 앞 화면이 있어도 모른다 */
export function previousPath(index = historyIndex()): string | undefined {
	return visited.get(index - 1);
}

export function isSharePath(path: string | undefined): boolean {
	return path !== undefined && path.startsWith("/s/");
}

/** 로그인 없이 열리는 화면. 로그인 화면에서 다른 곳으로 돌아가면 다시 로그인 화면으로 넘겨져 맴돈다 */
export function isPublicPath(path: string | undefined): boolean {
	return path === "/" || isSharePath(path);
}

/** 앞 화면으로 갈 수 있으면 -1, 아니면 fallback */
export function backTarget({ index, fallback, blocked = false }: { index: number; fallback: string; blocked?: boolean }): -1 | string {
	return index > 0 && !blocked ? -1 : fallback;
}
