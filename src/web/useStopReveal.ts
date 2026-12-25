import { useEffect, useRef } from "react";
import { stopConfetti } from "./confetti.ts";
import { stopRevealSound } from "./sound.ts";

/** 화면을 벗어나면(닫기, 이동, 숨김) 카드 공개 소리와 효과를 멈춘다. clear 는 숨길 때 화면에 그린 효과를 지운다 */
export function useStopReveal(clear: () => void): void {
	const clearRef = useRef(clear);
	useEffect(() => {
		clearRef.current = clear;
	});
	useEffect(() => {
		function onVisibility() {
			if (!document.hidden) return;
			stop();
			clearRef.current();
		}
		document.addEventListener("visibilitychange", onVisibility);
		return () => {
			document.removeEventListener("visibilitychange", onVisibility);
			stop();
		};
	}, []);
}

function stop(): void {
	stopRevealSound();
	stopConfetti();
}
