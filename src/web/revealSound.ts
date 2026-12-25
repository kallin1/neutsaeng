/**
 * 카드 공개 효과음 파일을 받아 Web Audio 로 재생한다(sound.ts 가 처음 쓸 때 받는다).
 * 출처: assets/sounds/CREDITS.md
 */
import type { CopyKind } from "./components/CopyCard.tsx";
import praiseUrl from "./assets/sounds/praise-party-horn.mp3?url";
import roastUrl from "./assets/sounds/roast-cheer.mp3?url";

const URLS: Record<CopyKind, string> = { praise: praiseUrl, roast: roastUrl };
/** 끝에서 이만큼 음량을 0으로 내린다. 환호는 잘라낸 채 끝나면 뚝 끊겨서 */
const FADE_OUT_S: Record<CopyKind, number> = { praise: 0, roast: 2 };
/** 받는 게 이보다 늦어지면 효과와 어긋나서 내지 않는다 */
const MAX_LATE_S = 0.5;

const files = new Map<CopyKind, Promise<ArrayBuffer>>();
const buffers = new Map<CopyKind, Promise<AudioBuffer>>();

/** 카드가 열릴 수 있게 되면 파일을 미리 받아 둔다 */
export function preload(kind: CopyKind): void {
	void fetchFile(kind).catch(() => undefined);
}

export async function play(ctx: AudioContext, kind: CopyKind, startAt: number, signal: AbortSignal): Promise<void> {
	const buffer = await decode(ctx, kind);
	if (signal.aborted || ctx.currentTime > startAt + MAX_LATE_S) return;
	const at = Math.max(startAt, ctx.currentTime);
	const source = ctx.createBufferSource();
	source.buffer = buffer;
	source.connect(fadeOut(ctx, kind, at + buffer.duration)).connect(ctx.destination);
	source.start(at);
	const stop = () => source.stop();
	signal.addEventListener("abort", stop, { once: true });
	source.onended = () => signal.removeEventListener("abort", stop);
}

function fadeOut(ctx: AudioContext, kind: CopyKind, endAt: number): GainNode {
	const gain = ctx.createGain();
	const length = FADE_OUT_S[kind];
	if (length > 0) {
		gain.gain.setValueAtTime(1, endAt - length);
		gain.gain.linearRampToValueAtTime(0, endAt);
	}
	return gain;
}

/** 실패하면 기억하지 않아 다음에 다시 받는다 */
function fetchFile(kind: CopyKind): Promise<ArrayBuffer> {
	let file = files.get(kind);
	if (!file) {
		file = fetch(URLS[kind]).then((res) => {
			if (!res.ok) throw new Error(`sound ${res.status}`);
			return res.arrayBuffer();
		});
		file.catch(() => files.delete(kind));
		files.set(kind, file);
	}
	return file;
}

function decode(ctx: AudioContext, kind: CopyKind): Promise<AudioBuffer> {
	let buffer = buffers.get(kind);
	if (!buffer) {
		// decodeAudioData 가 넘긴 데이터를 비워서 받아 둔 원본은 복사해 넘긴다
		buffer = fetchFile(kind).then((data) => ctx.decodeAudioData(data.slice(0)));
		buffer.catch(() => buffers.delete(kind));
		buffers.set(kind, buffer);
	}
	return buffer;
}
