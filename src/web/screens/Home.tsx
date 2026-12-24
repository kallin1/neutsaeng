import { useEffect, useState } from "react";
import { Link, useNavigate, useRouteLoaderData } from "react-router";
import { fallbackSeed, pickFallback } from "../../copy/fallback.ts";
import { boardStartOf, daysBetween, deadlineOf, SEASON_LAST_DAY } from "../../shared/day.ts";
import type { GoalView } from "../../shared/goal.ts";
import type { HomeView } from "../../shared/home.ts";
import type { AccountView } from "../../shared/me.ts";
import { useAskFriends } from "../askFriends.ts";
import { boardCells } from "../board.ts";
import { AskFriendsButton } from "../components/AskFriendsButton.tsx";
import { Avatar } from "../components/Avatar.tsx";
import { Candle } from "../components/Candle.tsx";
import { CopyCard } from "../components/CopyCard.tsx";
import { OutlineButton } from "../components/OutlineButton.tsx";
import { PrimaryButton } from "../components/PrimaryButton.tsx";
import { RecordBoard } from "../components/RecordBoard.tsx";
import { RevealCard } from "../components/RevealCard.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { TextField } from "../components/TextField.tsx";
import { TopBar } from "../components/TopBar.tsx";
import { hms, monthDay, monthDayWeekday } from "../format.ts";
import { checkErrorMessage, saveCheck } from "../check.ts";
import { fetchTodayCopy, fetchYesterdayCopy, type CopyView } from "../copyApi.ts";
import { fetchHome } from "../home.ts";
import { homeCardOf, type HomeCard } from "../homeCard.ts";
import { fetchResult } from "../result.ts";
import { phaseOf } from "../phase.ts";
import { isRevealed, markRevealed } from "../reveal.ts";
import styles from "./Home.module.css";

/** 마감 4시간 전(= 한국 시간 밤 12시)부터는 재촉 문구를 보여준다. */
const LATE_NIGHT_MS = 4 * 60 * 60 * 1000;

/** 목표가 없으면 목표 등록으로, 로그인이 풀렸으면 로그인으로 보낸다. */
type Source = { kind: "loading" } | { kind: "ready"; home: HomeView; goal: GoalView } | { kind: "error" };

/** 오늘 체크: 했으면 한 줄 기록(없으면 "") */
type Today = { done: false } | { done: true; note: string };

/** 시즌이 끝난 뒤 결과 집계 상태. 못 받았으면 결과 카드가 다시 알려 주므로 ready 로 둔다. */
type ResultStatus = "loading" | "pending" | "ready";

export function Home() {
	const navigate = useNavigate();
	const name = (useRouteLoaderData("session") as AccountView | undefined)?.displayName ?? "";
	const [source, setSource] = useState<Source>({ kind: "loading" });
	const seasonOver = source.kind === "ready" && source.home.today > SEASON_LAST_DAY;
	const now = useNow(!seasonOver);
	const [today, setToday] = useState<Today>({ done: false });
	const [todayCopy, setTodayCopy] = useState<CopyView | null>(null);
	const [yesterdayCopy, setYesterdayCopy] = useState<CopyView | null>(null);
	const [note, setNote] = useState("");
	const [loadingToday, setLoadingToday] = useState(false);
	const [loadingYesterday, setLoadingYesterday] = useState(false);
	const [saving, setSaving] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);
	// 체크 직후 양초를 한 번 흔들고 도장을 찍는다(들어왔을 때 이미 했으면 흔들지 않음)
	const [shake, setShake] = useState(0);
	const askFriends = useAskFriends(source.kind === "ready" ? source.goal.text : "", source.kind === "ready" ? source.home.shareId : null);
	const [resultStatus, setResultStatus] = useState<ResultStatus>("loading");

	// 들어올 때 홈 데이터를 받는다. 홈 카드 문구가 아직 없으면 이어서 받는다(오늘 칭찬은 지난번 요청 실패, 어제 돌려까기는 다음 접속 때 공개).
	useEffect(() => {
		let alive = true;
		void fetchHome().then(async (r) => {
			if (!alive) return;
			if (!r.ok) {
				if (r.error === "unauthorized") return navigate("/login");
				return setSource({ kind: "error" });
			}
			const { home } = r;
			if (!home.goal) return navigate("/goal", { replace: true });
			setSource({ kind: "ready", home, goal: home.goal });
			setYesterdayCopy(home.yesterday?.copy ?? null);
			if (home.todayCheck) {
				setToday({ done: true, note: home.todayCheck.note ?? "" });
				setTodayCopy(home.todayCopy);
			}
			const card = homeCardOf({
				today: home.today,
				todayDone: !!home.todayCheck,
				todayNote: home.todayCheck?.note ?? "",
				todayCopy: home.todayCopy,
				yesterday: home.yesterday,
			});
			await Promise.all([card && !card.copy && loadCardCopy(card), home.today > SEASON_LAST_DAY && loadResult()]);
		});

		async function loadCardCopy(card: HomeCard) {
			const praise = card.kind === "praise";
			const setLoading = praise ? setLoadingToday : setLoadingYesterday;
			setLoading(true);
			const copy = praise ? await fetchTodayCopy() : await fetchYesterdayCopy(card.judgeDate);
			if (!alive) return;
			setLoading(false);
			(praise ? setTodayCopy : setYesterdayCopy)(copy);
		}

		async function loadResult() {
			const result = await fetchResult();
			if (!alive) return;
			if (!result.ok && result.error === "unauthorized") return navigate("/login");
			setResultStatus(result.ok && result.view.status === "pending" ? "pending" : "ready");
		}
		return () => {
			alive = false;
		};
	}, [navigate]);

	const ready = source.kind === "ready" ? source : null;
	const msLeft = ready ? deadlineOf(ready.home.today).getTime() - now.getTime() : Infinity;

	// 화면을 연 채로 판정 시각(새벽 4시)이 지나면 새 판정일 데이터로 다시 그린다.
	useEffect(() => {
		if (msLeft <= 0) window.location.reload();
	}, [msLeft]);

	async function complete() {
		if (saving) return;
		setSaving(true);
		setNotice(null);
		const result = await saveCheck(note.trim());
		setSaving(false);
		if (!result.ok) {
			if (result.error === "unauthorized") return navigate("/login");
			return setNotice(checkErrorMessage(result.error));
		}
		setToday({ done: true, note: result.check.note ?? "" });
		setShake((n) => n + 1);
		setLoadingToday(true);
		// 체크 저장과 별도 요청. 실패하면 공용 문구.
		const copy = await fetchTodayCopy();
		setLoadingToday(false);
		setTodayCopy(copy);
	}

	if (source.kind === "loading") return <Screen label="홈">{null}</Screen>;
	if (source.kind === "error") {
		return (
			<Screen label="홈">
				<p className={styles.notice} role="alert">
					홈을 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.
				</p>
			</Screen>
		);
	}

	const { home, goal } = source;
	// 판정일은 서버가 정한 값을 쓴다(기기 시계가 틀려도 날짜가 어긋나지 않게).
	const todayDate = home.today;
	const startDate = goal.startDate;
	const dayIndex = daysBetween(startDate, todayDate) + 1;
	const joinedDays = daysBetween(startDate, goal.endDate) + 1;
	const betTotal = home.betCounts.success + home.betCounts.fail;
	const lateNight = !today.done && msLeft <= LATE_NIGHT_MS;
	const seasonStart = boardStartOf(startDate);
	const lateStart = startDate !== seasonStart;
	const cells = boardCells({ seasonStart, startDate, today: todayDate, results: home.results, todayDone: today.done });
	const goalText = goal.text;
	const phase = phaseOf(todayDate, startDate);
	const stamped = today.done || seasonOver;
	const card = homeCardOf({
		today: todayDate,
		todayDone: today.done,
		todayNote: today.done ? today.note : "",
		todayCopy,
		yesterday: home.yesterday && { ...home.yesterday, copy: yesterdayCopy },
	});

	return (
		<Screen label="홈" phase={phase.phase}>
			<TopBar
				right={
					<div className={styles.topRight}>
						<div className={styles.date}>{monthDayWeekday(todayDate)}</div>
						<Link to="/account" aria-label="내 계정">
							<Avatar name={name} />
						</Link>
					</div>
				}
			/>

			<div className={styles.section}>
				<section className={styles.poster} aria-label="내 목표">
					<div className={styles.posterHead}>
						<span className={styles.posterLabel}>~ 12/31 한정</span>
						<span className={styles.badge}>{phase.badge}</span>
					</div>
					<Candle phase={phase.phase} wax={phase.wax} shake={shake} />
					<p className={styles.mood}>{phase.mood}</p>
					<div className={styles.goalBox}>
						<span className={styles.goalLabel}>ONE &amp; ONLY GOAL</span>
						<div className={styles.goal}>{goalText}</div>
						{/* 체크했다는 표시는 버튼 글자("오늘의 챌린지 완료!")로도 읽힌다 */}
						<div className={`${styles.stamp} ${stamped ? styles.stampOn : ""}`} aria-hidden="true">
							{phase.stamp}
						</div>
					</div>
					{/* 고칠 수 있는 날(베팅 마감일까지, 아직 안 고쳤을 때)에만 보인다. 판단은 서버 값(editableToday) */}
					{goal.editableToday && !seasonOver && (
						<Link to="/goal/edit" className={styles.editGoal}>
							목표 고치기 ›
						</Link>
					)}
					{/* 참여 1일이면 베팅을 받지 않는다 */}
					{goal.betDeadlineDate !== null && (
						<div className={styles.betSummary}>
							<div className={styles.betHead}>
								<span>친구들의 예측</span>
								{betTotal === 0 ? (
									<span>아직 없어요</span>
								) : (
									<span className={styles.betCounts}>
										<span className={styles.betSuccess}>성공 {home.betCounts.success}</span>
										<span className={styles.betFail}>실패 {home.betCounts.fail}</span>
									</span>
								)}
							</div>
							{/* 한 명에 점 하나. 색 구분은 위 글자가 대신 읽힌다 */}
							{betTotal > 0 && (
								<div className={styles.betDots} aria-hidden="true">
									{Array.from({ length: home.betCounts.success }, (_, i) => (
										<span key={`s${i}`} className={`${styles.betDot} ${styles.betDotSuccess}`} />
									))}
									{Array.from({ length: home.betCounts.fail }, (_, i) => (
										<span key={`f${i}`} className={`${styles.betDot} ${styles.betDotFail}`} />
									))}
								</div>
							)}
						</div>
					)}
				</section>
				<div className={styles.goalActions}>
					{/* 0명이어도 들어가 볼 수 있게 늘 둔다 */}
					{goal.betDeadlineDate !== null && <OutlineButton to="/bets">친구들의 예측 보기</OutlineButton>}
					{askFriends.ask && <AskFriendsButton onClick={askFriends.ask} />}
				</div>
				{askFriends.notice && (
					<p className={styles.shareNotice} role="status">
						{askFriends.notice}
					</p>
				)}
			</div>

			{/* 체크 뒤에는 같은 새벽 4시가 마감이 아니라 다음 판이 열리는 때다 */}
			<div className={`${styles.status} ${styles.partStart}`}>
				{seasonOver ? (
					<span className={styles.statusText}>수고했어요!</span>
				) : (
					<div className={`${styles.deadline} ${lateNight ? styles.deadlineLate : ""}`}>
						{today.done ? "내일 시작까지" : lateNight ? "진짜 안 할 거예요?" : "새벽 4시 마감까지"}
						<span className={styles.countdown}>{hms(Math.max(0, msLeft))}</span>
					</div>
				)}
			</div>

			{seasonOver ? (
				<div className={styles.check}>
					{resultStatus === "ready" ? (
						<PrimaryButton size="xl" to="/card/result">
							결과 보기
						</PrimaryButton>
					) : (
						<PrimaryButton size="xl" onClick={() => undefined} disabled>
							{resultStatus === "pending" ? "집계 중" : "불러오는 중…"}
						</PrimaryButton>
					)}
				</div>
			) : today.done ? (
				// 체크 뒤에도 같은 자리에 두어 무엇이 끝났는지 보이게 한다. 한 줄 기록은 카드에 나온다
				<div className={styles.check}>
					<PrimaryButton size="xl" onClick={() => undefined} disabled>
						오늘의 챌린지 완료!
					</PrimaryButton>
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
						{saving ? "저장 중…" : "도장 쾅! 찍기"}
					</PrimaryButton>
				</div>
			)}

			{card && (
				<div className={`${styles.section} ${styles.partStart}`}>
					<div className={styles.sectionTitle}>{card.title}</div>
					<HomeRevealCard
						// 어제 카드에서 오늘 칭찬으로 바뀌면 새 카드로 그려 그 카드의 연 상태를 따른다
						key={`${card.kind}:${card.judgeDate}`}
						card={card}
						goal={goal.text}
						loading={card.kind === "praise" ? loadingToday : loadingYesterday}
					/>
				</div>
			)}

			<div className={`${styles.section} ${styles.partStart}`}>
				<div className={styles.sectionHead}>
					<div className={styles.sectionTitle}>
						기록{lateStart && <span className={styles.recordSince}> ({monthDay(startDate)}부터)</span>}
					</div>
					{!seasonOver && <div className={styles.progress}>{dayIndex === joinedDays ? "오늘이 마지막 날" : `${joinedDays}일 중 ${dayIndex}일째`}</div>}
				</div>
				<RecordBoard days={cells} />
			</div>

			<ScreenFooter gap="sm">
				<OutlineButton to="/history">이전 기록 보기</OutlineButton>
			</ScreenFooter>
		</Screen>
	);
}

/** 홈 카드. 이 기기에서 연 적이 없으면 닫힌 채 흔들리다가 눌러 연다 */
function HomeRevealCard({ card, goal, loading }: { card: HomeCard; goal: string; loading: boolean }) {
	const [revealed, setRevealed] = useState(() => isRevealed(card.kind, card.judgeDate));
	const making = card.kind === "praise" ? "칭찬 만드는 중…" : "돌려까기 만드는 중…";
	return (
		<>
			<RevealCard
				kind={card.kind}
				ready={!loading}
				revealed={revealed}
				onReveal={() => {
					markRevealed(card.kind, card.judgeDate);
					setRevealed(true);
				}}
			>
				<CopyCard
					kind={card.kind}
					goal={goal}
					tinted
					text={loading ? making : (card.copy?.text ?? pickFallback(card.kind, fallbackSeed(card.judgeDate)))}
					note={card.kind === "praise" ? card.note : null}
				/>
			</RevealCard>
			{/* 열기 전에는 내용을 모르니 공유도 연 뒤에 */}
			{revealed && <OutlineButton to={`/card/day?date=${card.judgeDate}`}>이 카드 공유하기</OutlineButton>}
		</>
	);
}

/** 지금 시각(1초마다 갱신). 마감 카운트다운용이라 시즌이 끝나면 멈춘다 */
function useNow(running: boolean): Date {
	const [now, setNow] = useState(() => new Date());
	useEffect(() => {
		if (!running) return;
		const id = window.setInterval(() => setNow(new Date()), 1000);
		return () => window.clearInterval(id);
	}, [running]);
	return now;
}
