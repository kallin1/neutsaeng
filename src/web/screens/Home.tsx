import { useEffect, useState } from "react";
import { Link, useNavigate, useRouteLoaderData } from "react-router";
import { fallbackSeed, pickFallback } from "../../copy/fallback.ts";
import { boardStartOf, daysBetween, daysLeft, deadlineOf, SEASON_LAST_DAY } from "../../shared/day.ts";
import type { GoalView } from "../../shared/goal.ts";
import type { HomeView } from "../../shared/home.ts";
import type { AccountView } from "../../shared/me.ts";
import { boardCells } from "../board.ts";
import { Avatar } from "../components/Avatar.tsx";
import { Card, CardLabel } from "../components/Card.tsx";
import { OutlineButton } from "../components/OutlineButton.tsx";
import { PrimaryButton } from "../components/PrimaryButton.tsx";
import { RecordBoard } from "../components/RecordBoard.tsx";
import { RevealCard } from "../components/RevealCard.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { TextField } from "../components/TextField.tsx";
import { TopBar } from "../components/TopBar.tsx";
import { hms, monthDay, monthDayWeekday } from "../format.ts";
import { checkErrorMessage, saveCheck } from "../check.ts";
import { fetchTodayCopy, type CopyView } from "../copyApi.ts";
import { fetchHome } from "../home.ts";
import { fetchResult } from "../result.ts";
import { isRevealed, markRevealed } from "../reveal.ts";
import { fetchMyShareLink, shareLink } from "../shareApi.ts";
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
	const [note, setNote] = useState("");
	const [loadingCopy, setLoadingCopy] = useState(false);
	const [praiseRevealed, setPraiseRevealed] = useState(false);
	const [roastRevealed, setRoastRevealed] = useState(false);
	const [saving, setSaving] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);
	const [sharing, setSharing] = useState(false);
	const [shareNotice, setShareNotice] = useState<string | null>(null);
	const [resultStatus, setResultStatus] = useState<ResultStatus>("loading");

	// 들어올 때 홈 데이터를 받는다. 오늘 체크는 했는데 문구를 아직 못 받았으면(지난번 요청 실패) 이어서 받는다.
	useEffect(() => {
		let alive = true;
		void fetchHome().then(async (r) => {
			if (!alive) return;
			if (!r.ok) {
				if (r.error === "unauthorized") return navigate("/login");
				return setSource({ kind: "error" });
			}
			if (!r.home.goal) return navigate("/goal", { replace: true });
			setSource({ kind: "ready", home: r.home, goal: r.home.goal });
			setPraiseRevealed(isRevealed("praise", r.home.today));
			setRoastRevealed(!!r.home.yesterdayFail && isRevealed("roast", r.home.yesterdayFail.judgeDate));
			if (r.home.today > SEASON_LAST_DAY) {
				const result = await fetchResult();
				if (!alive) return;
				if (!result.ok && result.error === "unauthorized") return navigate("/login");
				return setResultStatus(result.ok && result.view.status === "pending" ? "pending" : "ready");
			}
			if (!r.home.todayCheck) return;
			setToday({ done: true, note: r.home.todayCheck.note ?? "" });
			setTodayCopy(r.home.todayCopy);
			if (r.home.todayCopy) return;
			setLoadingCopy(true);
			const copy = await fetchTodayCopy();
			if (!alive) return;
			setLoadingCopy(false);
			setTodayCopy(copy);
		});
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
		setLoadingCopy(true);
		// 체크 저장과 별도 요청. 실패하면 공용 문구.
		const copy = await fetchTodayCopy();
		setLoadingCopy(false);
		setTodayCopy(copy);
	}

	/** 내 공유 링크를 받아 휴대폰은 공유 시트, PC 는 복사. 둘 다 안 되면 주소를 보여줘 직접 복사하게 한다. */
	async function shareMyGoal(goalText: string) {
		if (sharing) return;
		setSharing(true);
		setShareNotice(null);
		const link = await fetchMyShareLink(window.location.origin);
		if (!link.ok) {
			setSharing(false);
			if (link.error === "unauthorized") return navigate("/login");
			return setShareNotice("링크를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.");
		}
		const outcome = await shareLink({ text: `내 목표: ${goalText}. 끝까지 해낼지 걸어 봐!`, url: link.url });
		setSharing(false);
		if (outcome === "copied") setShareNotice("링크를 복사했어요. 친구에게 붙여 넣어 보내 주세요.");
		if (outcome === "failed") setShareNotice(`이 주소를 복사해 보내 주세요: ${link.url}`);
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
	const lateNight = !today.done && msLeft <= LATE_NIGHT_MS;
	const seasonStart = boardStartOf(startDate);
	const lateStart = startDate !== seasonStart;
	const cells = boardCells({ seasonStart, startDate, today: todayDate, results: home.results, todayDone: today.done });
	const goalText = goal.text;
	// 어제 실패면 링크를 보여주고, 이 기기에서 연 돌려까기면 문구도 미리 보여준다(열기 전에 내용이 보이지 않게).
	const roastLink = home.yesterdayFail && {
		text: (roastRevealed && home.yesterdayFail.roast?.text) || "새벽 4시 판정이 나왔어요",
	};

	return (
		<Screen label="홈">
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

			{seasonOver ? (
				<div className={styles.stats}>
					<div className={styles.daysLeft}>수고했어요!</div>
				</div>
			) : (
				<div className={styles.stats}>
					<div className={styles.dayBlock}>
						<span className={styles.dayIndex}>DAY {dayIndex}</span>
						{/* 오늘 판정일 안의 한 시각으로 센다(서버 판정일 기준) */}
						<div className={styles.daysLeft}>남은 {daysLeft(new Date(deadlineOf(todayDate).getTime() - 1))}일</div>
					</div>
					<div className={`${styles.deadline} ${lateNight ? styles.deadlineLate : ""}`}>
						{lateNight ? "진짜 안 할 거예요?" : "새벽 4시 마감까지"}
						<br />
						<span className={styles.countdown}>{hms(Math.max(0, msLeft))}</span>
					</div>
				</div>
			)}

			<Card>
				<CardLabel>내 목표</CardLabel>
				<div className={styles.goal}>{goalText}</div>
				{/* 고칠 수 있는 날(베팅 마감일까지, 아직 안 고쳤을 때)에만 보인다. 판단은 서버 값(editableToday) */}
				{goal.editableToday && !seasonOver && (
					<Link to="/goal/edit" className={styles.editGoal}>
						목표 고치기 ›
					</Link>
				)}
			</Card>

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
				<RevealCard
					kind="praise"
					ready={!loadingCopy}
					revealed={praiseRevealed}
					onReveal={() => {
						markRevealed("praise", todayDate);
						setPraiseRevealed(true);
					}}
				>
					<div className={styles.praise}>
						<div className={styles.praiseLabel}>칭찬 도착</div>
						<div className={styles.praiseText}>
							{loadingCopy ? "칭찬 만드는 중…" : (todayCopy?.text ?? pickFallback("praise", fallbackSeed(todayDate)))}
						</div>
						<div className={styles.praiseNote}>오늘 한 줄: {(today.done && today.note) || "(말없이 해냄)"}</div>
					</div>
				</RevealCard>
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
					기록{lateStart && <span className={styles.recordSince}> ({monthDay(startDate)}부터)</span>}
				</div>
				<RecordBoard days={cells} />
			</div>

			<ScreenFooter gap="sm">
				{roastLink && (
					<Link to="/roast" className={styles.roastLink}>
						<span className={styles.roastLabel}>어제 받은 한마디 ›</span>
						<span className={styles.roastText}>{roastLink.text}</span>
					</Link>
				)}
				<OutlineButton onClick={() => void shareMyGoal(goalText)}>
					{sharing ? "링크 만드는 중…" : "친구에게 내 목표 보내기"}
				</OutlineButton>
				{shareNotice && (
					<p className={styles.shareNotice} role="status">
						{shareNotice}
					</p>
				)}
				<Link to="/friends" className={styles.friendsLink}>
					<span className={styles.friendsLabel}>친구들 보러 가기</span>
					<span className={styles.friendsCount}>{home.friendCount}명 ›</span>
				</Link>
				{home.betCount > 0 && (
					<Link to="/bets" className={styles.betsLink}>
						나한테 건 베팅 {home.betCount}명 ›
					</Link>
				)}
			</ScreenFooter>
		</Screen>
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
