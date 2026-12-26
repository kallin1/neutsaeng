import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { daysLeft } from "../../shared/day.ts";
import { Candle } from "../components/Candle.tsx";
import { fetchGoal } from "../goal.ts";
import styles from "./Start.module.css";

const COUNT_MS = 750;
/** 촛불이 붙고 홈으로 넘어가기까지. Start.module.css 의 ignite 길이와 같다 */
const FLAME_MS = 1400;

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** 목표를 정한 뒤 한 번 보는 인트로: 남은 날부터 1까지 세고, 촛불이 붙으면 홈으로 간다 */
export function Start() {
	const navigate = useNavigate();
	// 보여 주기만 하는 숫자라 랜딩처럼 기기 시각으로 센다. 0 이면 촛불 차례다. 움직임 줄이기를 켰으면 세지 않는다
	const [count, setCount] = useState(() => (prefersReducedMotion() ? 0 : daysLeft(new Date())));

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
			() => (count > 0 ? setCount(count - 1) : void navigate("/home", { replace: true })),
			count > 0 ? COUNT_MS : FLAME_MS,
		);
		return () => clearTimeout(timer);
	}, [count, navigate]);

	return (
		<main className={styles.screen} aria-label="시작">
			{count > 0 ? (
				<>
					<p className={styles.question}>2026년, 얼마나 남았지?</p>
					{/* 숫자마다 새로 그려야 튀어나오는 움직임이 다시 시작한다 */}
					<div key={count} className={styles.count}>
						{count}
					</div>
				</>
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
