/**
 * 카드 공개 효과음. 소리 끄기 설정은 기기에만 저장하고, 재생 코드와 음원은 첫 화면 뒤에 받는다.
 */
import type { CopyKind } from "./components/CopyCard.tsx";
import { deviceStore, type KeyValueStore } from "./reveal.ts";

const KEY = "ns_sound";
/** 열리는 효과와 맞춰 소리를 낸다(RevealCard 의 효과 지연과 같은 값) */
const SOUND_DELAY_S = 0.2;

export function isSoundOn(store: KeyValueStore | null = deviceStore()): boolean {
	try {
		return store?.getItem(KEY) !== "off";
	} catch {
		return true;
	}
}

export function setSoundOn(on: boolean, store: KeyValueStore | null = deviceStore()): void {
	try {
		store?.setItem(KEY, on ? "on" : "off");
	} catch {
		// 저장하지 못해도 이번 화면에서는 바꾼 대로 동작한다
	}
	if (!on) stopRevealSound();
}

const loadPlayer = () => import("./revealSound.ts");

/** 카드가 열릴 수 있게 되면 미리 받아 둔다(누른 순간 바로 소리 나게) */
export function preloadRevealSound(kind: CopyKind): void {
	void loadPlayer()
		.then((player) => player.preload(kind))
		.catch(() => undefined);
}

let context: AudioContext | null = null;

/** 브라우저는 사용자가 누른 그 순간 만들거나 깨운 AudioContext 만 소리를 내게 해서 클릭 처리 안에서 바로 부른다 */
function contextInGesture(): AudioContext | null {
	try {
		if (!context || context.state === "closed") context = new AudioContext();
		void context.resume().catch(() => undefined);
		return context;
	} catch {
		return null;
	}
}

/**
 * 누른 그 순간(클릭 처리 안)에 소리를 깨우고 파일을 받아 둔다. 문구를 기다렸다가 나중에 playRevealSound 를 불러도 소리가 난다
 * (한 번 깨운 AudioContext 는 계속 쓸 수 있다)
 */
export function primeRevealSound(kind: CopyKind): void {
	if (!isSoundOn()) return;
	contextInGesture();
	preloadRevealSound(kind);
}

let playback = new AbortController();

/** 나는 소리를 멈추고, 받는 중이거나 예약한 소리도 취소한다. 다음 재생에는 영향이 없다 */
export function stopRevealSound(): void {
	playback.abort();
	playback = new AbortController();
}

/** 카드를 누른 클릭 처리 안에서 부른다. 실패해도 공개는 그대로 된다 */
export function playRevealSound(kind: CopyKind): void {
	if (!isSoundOn()) return;
	const ctx = contextInGesture();
	if (!ctx) return;
	const startAt = ctx.currentTime + SOUND_DELAY_S;
	const { signal } = playback;
	void loadPlayer()
		.then((player) => player.play(ctx, kind, startAt, signal))
		.catch(() => undefined);
}
