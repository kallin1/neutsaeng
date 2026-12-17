import { useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router";
import { daysLeft, judgeDateOf } from "../../shared/day.ts";
import { boardCells } from "../board.ts";
import { BottomSheet, SheetText, SheetTitle } from "../components/BottomSheet.tsx";
import { Card, CardLabel } from "../components/Card.tsx";
import { PrimaryButton } from "../components/PrimaryButton.tsx";
import { RatioBar } from "../components/RatioBar.tsx";
import { RecordBoard } from "../components/RecordBoard.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { SocialButton } from "../components/SocialButton.tsx";
import { TopBar } from "../components/TopBar.tsx";
import { friends, RELEASE_DATE, shareBet, shareScenarios, type Friend } from "../mock.ts";
import { useMockState } from "../state.tsx";
import styles from "./Share.module.css";

type Pick = "success" | "fail";

/** 친구 목표 공유 페이지. 로그인 없이 열린다. */
export function Share() {
	const { id } = useParams();
	const { shareState } = useMockState();
	const friend = friends.find((f) => f.id === id);
	if (!friend) return <Navigate to="/" replace />;

	const scenario = shareScenarios[shareState];
	const today = judgeDateOf(scenario.now);
	const left = daysLeft(scenario.now);
	const cells = boardCells({
		seasonStart: RELEASE_DATE,
		startDate: scenario.startDate,
		today,
		results: scenario.results,
		todayDone: scenario.todayDone,
	});

	return (
		<Screen label={`${friend.name}의 목표`} variant="share">
			<TopBar
				size="sm"
				right={
					<Link to="/" className={styles.what}>
						늦생이 뭔데?
					</Link>
				}
			/>

			<Card as="section" label={`${friend.name}의 목표`} radius="lg" padding="18px" gap={14}>
				<div className={styles.goalHead}>
					<CardLabel>{friend.name}의 목표</CardLabel>
					<div className={styles.goal}>{friend.goal}</div>
				</div>
				<RecordBoard days={cells} tone="cream" size="sm" />
				<div className={styles.goalFoot}>
					<span>
						<b className={styles.left}>남은 {left}일</b>
					</span>
					<span className={styles.todayState}>오늘 · {scenario.todayDone ? "완료" : "아직"}</span>
				</div>
			</Card>

			{/* 상태가 바뀌면 고른 값도 처음으로 */}
			{shareState === "open" ? <BetOpen key="open" friend={friend} /> : <BetClosed key="closed" left={left} />}
		</Screen>
	);
}

function BetOpen({ friend }: { friend: Friend }) {
	const [pick, setPick] = useState<Pick | null>(null);
	const [locked, setLocked] = useState(false);
	const [sheet, setSheet] = useState(false);

	const confirm = () => {
		// 실제 로그인·저장은 아직 없다
		setSheet(false);
		setLocked(true);
	};

	return (
		<>
			<section aria-label="베팅" className={styles.bet}>
				<div className={styles.betHead}>
					<h2 className={styles.betTitle}>{friend.name}, 끝까지 해낼까?</h2>
					<div className={styles.betSub}>하루만 빼고 다 하면 성공</div>
				</div>
				<div className={styles.choices}>
					{(["success", "fail"] as const).map((side) => (
						<button
							key={side}
							type="button"
							className={[
								styles.choice,
								side === "success" ? styles.choiceSuccess : styles.choiceFail,
								pick === side ? styles.selected : "",
								pick && pick !== side ? styles.dimmed : "",
							].join(" ")}
							aria-pressed={pick === side}
							onClick={() => !locked && setPick(side)}
						>
							<span className={styles.choiceLabel}>{side === "success" ? "성공" : "실패"}</span>
							<span className={styles.choicePct}>{locked ? `${shareBet.afterLockPercent[side]}%` : ""}</span>
						</button>
					))}
				</div>
			</section>

			<ScreenFooter gap="sm">
				{pick && !locked && (
					<PrimaryButton size="md" onClick={() => setSheet(true)}>
						이걸로 건다
					</PrimaryButton>
				)}
				{locked && (
					<>
						<div className={styles.lockedText}>걸었어요. 결과는 1/1에.</div>
						<Link to="/goal" className={styles.tryLink}>
							나도 해보기 ›
						</Link>
					</>
				)}
				<div className={styles.note}>{shareBet.deadlineNote}</div>
			</ScreenFooter>

			<BottomSheet open={sheet} onClose={() => setSheet(false)} label="로그인">
				<SheetTitle>걸려면 누군지만 알려줘</SheetTitle>
				<SheetText>내 목표는 안 세워도 걸 수 있어요.</SheetText>
				<SocialButton provider="kakao" onClick={confirm}>
					카카오로 계속하기
				</SocialButton>
				<SocialButton provider="google" onClick={confirm}>
					Google로 계속하기
				</SocialButton>
				<button type="button" className={styles.later} onClick={() => setSheet(false)}>
					나중에
				</button>
			</BottomSheet>
		</>
	);
}

function BetClosed({ left }: { left: number }) {
	const navigate = useNavigate();
	const { success, fail } = shareBet.closedCounts;
	return (
		<>
			<section aria-label="베팅 결과" className={styles.result}>
				<div className={styles.betHead}>
					<h2 className={styles.betTitle}>친구 {success + fail}명이 걸었어요</h2>
					<div className={styles.betSub}>베팅은 마감됐어요. 결과는 1/1에.</div>
				</div>
				<div className={styles.counts}>
					<span className={styles.countSuccess}>성공 {success}</span>
					<span className={styles.countFail}>실패 {fail}</span>
				</div>
				<RatioBar success={success} fail={fail} />
			</section>
			<ScreenFooter gap="sm">
				<PrimaryButton size="md" onClick={() => navigate("/goal")}>
					나도 해보기
				</PrimaryButton>
				<div className={styles.note}>지금 시작해도 남은 {left}일은 할 수 있어요</div>
			</ScreenFooter>
		</>
	);
}
