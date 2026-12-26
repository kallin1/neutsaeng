import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { daysLeft } from "../../shared/day.ts";
import { Candle } from "../components/Candle.tsx";
import { fetchGoal } from "../goal.ts";
import styles from "./Start.module.css";

/** 묻고 답하는 줄("6.", "6주?")은 읽을 틈을 두고, 이어 세는 숫자는 그보다 빠르게 나온다 */
const LINE_MS = 900;
const COUNT_MS = 550;
/** 촛불이 붙고 홈으로 넘어가기까지. Start.module.css 의 ignite 길이와 같다 */
const FLAME_MS = 1400;

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** 목표를 정한 뒤 한 번 보는 인트로: "6." "6주?" "6… 5… 4… 3… 2… 1…"이 이어지고, 촛불이 붙으면 홈으로 간다 */
export function Start() {
	const navigate = useNavigate();
	// 보여 주기만 하는 숫자라 랜딩처럼 기기 시각으로 센다. 보는 중에 바뀌지 않게 처음 값으로 둔다
	const [left] = useState(() => daysLeft(new Date()));
	// 지금까지 나온 글자 수. "6.", "6주?", 그다음 숫자 하나씩이고, 다 나온 뒤가 촛불 차례다
	const total = left > 0 ? left + 2 : 0;
	const [step, setStep] = useState(() => (prefersReducedMotion() ? total : 0));
	const burning = left <= 0 || step > total;

	useEffect(() => {
		let active = true;
		void fetchGoal().then((result) => {
			if (active && !result.ok && result.error === "no_goal") navigate("/goal", { replace: true });
		});
		return () => {
			active = false;
		};
	}, [navigate]);

	useEffect(() => {
		const timer = window.setTimeout(
			// 홈에서 뒤로 눌렀을 때 인트로가 다시 나오지 않게 바꿔 넣는다
			() => (burning ? void navigate("/home", { replace: true }) : setStep(step + 1)),
			burning ? FLAME_MS : step > 2 && step < total ? COUNT_MS : LINE_MS,
		);
		return () => clearTimeout(timer);
	}, [step, total, burning, navigate]);

	// 자리는 처음부터 잡아 두고 보이기만 바꿔야 줄이 늘 때 위 글자가 밀리지 않는다
	const shown = (order: number) => (step >= order ? styles.shown : styles.hidden);

	return (
		<main className={styles.screen} aria-label="시작">
			{!burning ? (
				<div className={styles.lines}>
					<p className={styles.question}>2026년, 얼마나 남았지?</p>
					<p className={`${styles.line} ${shown(1)}`}>{left}.</p>
					<p className={`${styles.line} ${shown(2)}`}>{left}주?</p>
					<p className={styles.lineLast}>
						{Array.from({ length: left }, (_, i) => (
							<span key={i} className={shown(i + 3)}>
								{left - i}…
							</span>
						))}
					</p>
				</div>
			) : (
				<div className={styles.ignite}>
					<Candle level={4} pop={0} />
				</div>
			)}
			<button type="button" className={styles.skip} onClick={() => void navigate("/home", { replace: true })}>
				건너뛰기 ›
			</button>
		</main>
	);
}
