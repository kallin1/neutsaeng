import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const confetti = vi.hoisted(() => Object.assign(vi.fn(), { reset: vi.fn() }));
vi.mock("canvas-confetti", () => ({ default: confetti }));

type Source = { start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; onended: (() => void) | null };
let sources: Source[];
/** 풀기 전까지 decodeAudioData 가 기다린다 */
let releaseDecode: () => void;
let decodeGate: Promise<void>;

class FakeAudioContext {
	currentTime = 0;
	state = "running";
	destination = {};
	resume = async () => undefined;
	createGain = () => ({ connect: () => undefined, gain: { setValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined } });
	createBufferSource() {
		const source = { start: vi.fn(), stop: vi.fn(), onended: null, connect: (node: unknown) => node };
		sources.push(source);
		return source;
	}
	async decodeAudioData() {
		await decodeGate;
		return { duration: 3 };
	}
}

/** 재생 모듈까지 미리 불러온다. 불러오는 시간이 기다림에 섞이면 느린 PC 에서 실패한다 */
async function loadSound() {
	await import("./revealSound.ts");
	return import("./sound.ts");
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

beforeEach(() => {
	vi.resetModules();
	vi.clearAllMocks();
	sources = [];
	decodeGate = new Promise((resolve) => {
		releaseDecode = resolve;
	});
	vi.stubGlobal("AudioContext", FakeAudioContext);
	vi.stubGlobal("fetch", async () => new Response(new ArrayBuffer(8)));
	vi.stubGlobal("document", { documentElement: {} });
	vi.stubGlobal("getComputedStyle", () => ({ getPropertyValue: () => "#000" }));
});
afterEach(() => vi.unstubAllGlobals());

describe("stopRevealSound", () => {
	it("나는 소리를 멈추고, 다음 재생은 정상이다", async () => {
		const sound = await loadSound();
		releaseDecode();
		sound.playRevealSound("praise");
		await vi.waitFor(() => expect(sources[0]?.start).toHaveBeenCalledOnce());
		sound.stopRevealSound();
		expect(sources[0]?.stop).toHaveBeenCalledOnce();

		sound.playRevealSound("praise");
		await vi.waitFor(() => expect(sources[1]?.start).toHaveBeenCalledOnce());
		expect(sources[1]?.stop).not.toHaveBeenCalled();
	});

	it("받는 중에 멈추면 나중에도 시작하지 않는다", async () => {
		const sound = await loadSound();
		sound.playRevealSound("roast");
		await settle();
		sound.stopRevealSound();
		releaseDecode();
		await settle();
		expect(sources).toHaveLength(0);
	});

	it("재생, 정지, 재생이 이어지면(StrictMode) 마지막 것만 난다", async () => {
		const sound = await loadSound();
		sound.playRevealSound("praise");
		sound.stopRevealSound();
		sound.playRevealSound("praise");
		releaseDecode();
		await vi.waitFor(() => expect(sources).toHaveLength(1));
		await settle();
		expect(sources).toHaveLength(1);
		expect(sources[0]?.start).toHaveBeenCalledOnce();
		expect(sources[0]?.stop).not.toHaveBeenCalled();
	});

	it("소리를 끄면 나던 소리도 멈춘다", async () => {
		const sound = await loadSound();
		releaseDecode();
		sound.playRevealSound("praise");
		await vi.waitFor(() => expect(sources[0]?.start).toHaveBeenCalledOnce());
		sound.setSoundOn(false, null);
		expect(sources[0]?.stop).toHaveBeenCalledOnce();
	});

	it("다 난 소리는 다시 멈추지 않는다", async () => {
		const sound = await loadSound();
		releaseDecode();
		sound.playRevealSound("praise");
		await vi.waitFor(() => expect(sources[0]?.start).toHaveBeenCalledOnce());
		sources[0]?.onended?.();
		sound.stopRevealSound();
		expect(sources[0]?.stop).not.toHaveBeenCalled();
	});
});

describe("stopConfetti", () => {
	it("날리던 것을 지우고, 다음에는 다시 쏜다", async () => {
		const { fireConfetti, stopConfetti } = await import("./confetti.ts");
		await fireConfetti();
		expect(confetti).toHaveBeenCalledTimes(2);
		stopConfetti();
		expect(confetti.reset).toHaveBeenCalledOnce();
		await fireConfetti();
		expect(confetti).toHaveBeenCalledTimes(4);
		expect(confetti.reset).toHaveBeenCalledOnce();
	});

	it("예약했거나 받는 중에 멈추면 쏘지 않는다", async () => {
		const { fireConfetti, stopConfetti } = await import("./confetti.ts");
		const fired = [fireConfetti(), fireConfetti(10)];
		stopConfetti();
		await Promise.all(fired);
		expect(confetti).not.toHaveBeenCalled();
	});
});
