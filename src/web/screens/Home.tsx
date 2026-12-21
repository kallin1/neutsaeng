import { useState } from "react";
import { Link } from "react-router";
import { daysBetween, daysLeft, deadlineOf, judgeDateOf } from "../../shared/day.ts";
import { boardCells } from "../board.ts";
import { Avatar } from "../components/Avatar.tsx";
import { Card, CardLabel } from "../components/Card.tsx";
import { PrimaryButton } from "../components/PrimaryButton.tsx";
import { RecordBoard } from "../components/RecordBoard.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { TextField } from "../components/TextField.tsx";
import { TopBar } from "../components/TopBar.tsx";
import { hms, monthDay, monthDayWeekday } from "../format.ts";
import { checkErrorMessage, saveCheck } from "../check.ts";
import { describeCopy, devCheck, devToolsEnabled, fetchTodayCopy } from "../copyApi.ts";
import { homeScenarios, me, RELEASE_DATE, todayPraise } from "../mock.ts";
import { useMockState } from "../state.tsx";
import { useMockNow } from "../useMockNow.ts";
import styles from "./Home.module.css";

/** 마감 4시간 전(= 한국 시간 밤 12시)부터는 재촉 문구를 보여준다. */
const LATE_NIGHT_MS = 4 * 60 * 60 * 1000;

export function Home() {
	const state = useMockState();
	const scenario = homeScenarios[state.homeScenario];
	const now = useMockNow(scenario.now);
	const [note, setNote] = useState("");
	const [loadingCopy, setLoadingCopy] = useState(false);
	const [saving, setSaving] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);

	async function complete() {
		if (saving) return;
		const trimmed = note.trim();
		setSaving(true);
		setNotice(null);
		let result = await saveCheck(trimmed);
		// 로컬에서 목표 없이 화면만 볼 때는 개발용 사용자에게 목표와 체크를 대신 채운다.
		if (!result.ok && result.error === "no_goal" && devToolsEnabled && (await devCheck(state.goal, trimmed))) {
			result = { ok: true, created: true, check: { judgeDate: today, checkedAt: Date.now(), note: trimmed || null } };
		}
		setSaving(false);
		if (!result.ok) return setNotice(checkErrorMessage(result.error));
		state.completeToday(result.check.note ?? "");
		setLoadingCopy(true);
		// 체크 저장과 별도 요청. 실패하거나 로그인 전이면 예시 문구.
		const copy = await fetchTodayCopy();
		setLoadingCopy(false);
		state.setTodayCopy(copy);
		state.setDevResult(copy ? describeCopy(copy) : { label: "칭찬 요청 실패", detail: "예시 문구를 보여줘요" });
	}

	const today = judgeDateOf(now);
	const dayIndex = daysBetween(scenario.startDate, today) + 1;
	const msLeft = deadlineOf(today).getTime() - now.getTime();
	const lateNight = !state.todayDone && msLeft <= LATE_NIGHT_MS;
	const lateStart = scenario.startDate !== RELEASE_DATE;
	const cells = boardCells({
		seasonStart: RELEASE_DATE,
		startDate: scenario.startDate,
		today,
		results: scenario.results,
		todayDone: state.todayDone,
	});

	return (
		<Screen label="홈">
			<TopBar
				right={
					<div className={styles.topRight}>
						<div className={styles.date}>{monthDayWeekday(today)}</div>
						<Link to="/account" aria-label="내 계정">
							<Avatar name={state.name} />
						</Link>
					</div>
				}
			/>

			<div className={styles.stats}>
				<div className={styles.dayBlock}>
					<span className={styles.dayIndex}>DAY {dayIndex}</span>
					<div className={styles.daysLeft}>남은 {daysLeft(now)}일</div>
				</div>
				<div className={`${styles.deadline} ${lateNight ? styles.deadlineLate : ""}`}>
					{lateNight ? "진짜 안 할 거예요?" : "새벽 4시 마감까지"}
					<br />
					<span className={styles.countdown}>{hms(msLeft)}</span>
				</div>
			</div>

			<Card>
				<CardLabel>내 목표</CardLabel>
				<div className={styles.goal}>{state.goal}</div>
			</Card>

			{state.todayDone ? (
				<div className={styles.praise}>
					<div className={styles.praiseLabel}>칭찬 도착</div>
					<div className={styles.praiseText}>
						{loadingCopy ? "칭찬 만드는 중…" : (state.todayCopy?.text ?? todayPraise)}
					</div>
					<div className={styles.praiseNote}>오늘 한 줄: {state.todayNote || "(말없이 해냄)"}</div>
				</div>
			) : (
				<div className={styles.check}>
					<TextField
						id="today-note"
						label={
							<>
								오늘 한 줄 기록 <span className={styles.labelHint}>(선택 · 40자)</span>
							</>
						}
						value={note}
						onChange={setNote}
						maxLength={40}
						placeholder="예: 공원 3바퀴 뛰고 옴"
						gap={10}
					/>
					{notice && (
						<p className={styles.notice} role="alert">
							{notice}
						</p>
					)}
					<PrimaryButton size="xl" onClick={() => void complete()} disabled={saving}>
						{saving ? "저장 중…" : "완료"}
					</PrimaryButton>
				</div>
			)}

			<div className={styles.record}>
				<div className={styles.recordTitle}>
					기록{lateStart && <span className={styles.recordSince}> ({monthDay(scenario.startDate)}부터)</span>}
				</div>
				<RecordBoard days={cells} />
			</div>

			<ScreenFooter gap="sm">
				{scenario.yesterdayRoast && (
					<Link to="/roast" className={styles.roastLink}>
						<span className={styles.roastLabel}>어제 받은 한마디 ›</span>
						<span className={styles.roastText}>{scenario.yesterdayRoast}</span>
					</Link>
				)}
				<Link to="/friends" className={styles.friendsLink}>
					<span className={styles.friendsLabel}>친구들 보러 가기</span>
					<span className={styles.friendsCount}>{me.friendCount}명 ›</span>
				</Link>
				{scenario.showBets && (
					<Link to="/bets" className={styles.betsLink}>
						나한테 건 베팅 {me.bettorCount}명 ›
					</Link>
				)}
			</ScreenFooter>
		</Screen>
	);
}
