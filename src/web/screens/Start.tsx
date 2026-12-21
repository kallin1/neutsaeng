import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { PrimaryButton } from "../components/PrimaryButton.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { TextButton } from "../components/TextButton.tsx";
import { TopBar } from "../components/TopBar.tsx";
import { fetchGoal } from "../goal.ts";
import styles from "./Start.module.css";

const LINES = ["10.", "10주?", "10… 9… 8…"] as const;
const STEP_MS = 700;

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function Start() {
	const navigate = useNavigate();
	const [goal, setGoal] = useState<string | null>(null);
	const [step, setStep] = useState(0);
	const timers = useRef<number[]>([]);

	const play = useCallback(() => {
		timers.current.forEach(clearTimeout);
		if (prefersReducedMotion()) {
			setStep(LINES.length);
			return;
		}
		setStep(0);
		timers.current = LINES.map((_, i) => window.setTimeout(() => setStep(i + 1), (i + 1) * STEP_MS));
	}, []);

	useEffect(() => {
		let active = true;
		fetchGoal().then((result) => {
			if (!active) return;
			if (result.ok) setGoal(result.goal.text);
			else if (result.error === "no_goal") navigate("/goal", { replace: true });
		});
		return () => {
			active = false;
		};
	}, [navigate]);

	useEffect(() => {
		play();
		return () => timers.current.forEach(clearTimeout);
	}, [play]);

	return (
		<Screen label="시작">
			<TopBar />
			<div className={styles.center}>
				<div className={styles.question}>2026년, 얼마나 남았지?</div>
				<div className={styles.lines} aria-live="polite">
					{LINES.slice(0, step).map((line, i) => (
						<div key={line} className={i === LINES.length - 1 ? styles.lineLast : styles.line}>
							{line}
						</div>
					))}
				</div>
				<TextButton variant="underline" onClick={play}>
					다시 보기
				</TextButton>
			</div>
			<ScreenFooter>
				<PrimaryButton to="/home">오늘부터 한다</PrimaryButton>
				{goal && <div className={styles.note}>하루 목표: {goal}</div>}
			</ScreenFooter>
		</Screen>
	);
}
