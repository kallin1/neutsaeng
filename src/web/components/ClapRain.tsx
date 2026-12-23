import { useEffect, useRef, useState } from "react";
import styles from "./ClapRain.module.css";

const CLAPS = 16;
/** 이 시간 동안 화면 아래에서 끓듯이 하나씩 올라온다 */
const EMIT_MS = 1500;
/** 포물선을 나눠 그릴 구간 수 */
const STEPS = 20;
/** 올라가는 시간의 배수. 2 면 출발 높이로 돌아오고, 그보다 조금 더 떨어져 화면 밖으로 나간다 */
const FLIGHT = 2.2;
/** 가장 늦게 던진 박수가 화면 밖으로 떨어질 때까지 */
export const CLAP_RAIN_MS = 4000;

type Flight = { left: number; drift: number; peak: number; rise: number; delay: number };

/** 돌려까기를 열 때 화면 아래에서 물건처럼 던져졌다 떨어지는 박수 */
export function ClapRain({ delay }: { delay: number }) {
	const [flights] = useState(() => launch(delay));
	return (
		<div className={styles.layer} aria-hidden="true">
			{flights.map((f, i) => (
				<Clap key={i} flight={f} />
			))}
		</div>
	);
}

function Clap({ flight }: { flight: Flight }) {
	const ref = useRef<HTMLSpanElement>(null);
	useEffect(() => {
		const animation = ref.current?.animate(trajectory(flight), {
			duration: flight.rise * FLIGHT,
			delay: flight.delay,
			fill: "both",
		});
		return () => animation?.cancel();
	}, [flight]);
	return (
		<span ref={ref} className={styles.clap} style={{ left: `${flight.left}px` }}>
			<span className={styles.hands}>👏</span>
		</span>
	);
}

function launch(startDelay: number): Flight[] {
	const width = window.innerWidth;
	const height = window.innerHeight;
	return Array.from({ length: CLAPS }, (_, i) => ({
		left: width * (0.05 + Math.random() * 0.9),
		drift: (Math.random() * 2 - 1) * width * 0.15,
		// 화면 아래쪽에서만 놀도록 높이를 제한한다
		peak: height * (0.2 + Math.random() * 0.18),
		rise: 420 + Math.random() * 160,
		delay: startDelay + (EMIT_MS * i) / CLAPS + Math.random() * 80,
	}));
}

/** 공기 저항 없는 포물선(t 는 올라가는 시간 단위) */
function trajectory(f: Flight): Keyframe[] {
	return Array.from({ length: STEPS + 1 }, (_, k) => {
		const t = (k / STEPS) * FLIGHT;
		const x = f.drift * (t / FLIGHT);
		const y = -f.peak * (2 * t - t * t);
		return { transform: `translate(${x}px, ${y}px)` };
	});
}
