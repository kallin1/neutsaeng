import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { daysLeft } from "../../shared/day.ts";
import { PrimaryButton } from "../components/PrimaryButton.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { countdownLines } from "../format.ts";
import { fetchGoal } from "../goal.ts";
import styles from "./Start.module.css";

const STEP_MS = 700;

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** 목표를 정한 뒤 홈으로 가기 전에 한 번 보는 인트로 */
export function Start() {
	const navigate = useNavigate();
	// 보여 주기만 하는 숫자라 랜딩처럼 기기 시각으로 센다. 보는 중에 바뀌지 않게 처음 값으로 둔다
	const [lines] = useState(() => countdownLines(daysLeft(new Date())));
	const [step, setStep] = useState(() => (prefersReducedMotion() ? lines.length : 0));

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
		if (step >= lines.length) return;
		const timer = window.setTimeout(() => setStep(step + 1), STEP_MS);
		return () => clearTimeout(timer);
	}, [step, lines]);

	return (
		<Screen label="시작">
			<div className={styles.center}>
				<div className={styles.question}>2026년, 얼마나 남았지?</div>
				<div className={styles.lines} aria-live="polite">
					{lines.slice(0, step).map((line, i) => (
						<div key={line} className={i === lines.length - 1 ? styles.lineLast : styles.line}>
							{line}
						</div>
					))}
				</div>
			</div>
			<ScreenFooter>
				<PrimaryButton to="/home">시작하기</PrimaryButton>
			</ScreenFooter>
		</Screen>
	);
}
