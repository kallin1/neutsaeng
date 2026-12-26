/** 내 계정 촛불 그림의 색 수. tokens.css 의 --profile-1 부터 이 수만큼 있다 */
export const PROFILE_COLOR_COUNT = 6;

/**
 * 이름마다 무작위처럼 정해지는 색 번호(1부터).
 * 볼 때마다 색이 바뀌면 내 그림 같지 않아서, 저장하지 않고도 같은 이름이면 같은 색이 나오게 한다.
 */
export function profileColorOf(name: string): number {
	let hash = 7;
	for (const ch of name) hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) % 1_000_003;
	return (hash % PROFILE_COLOR_COUNT) + 1;
}
