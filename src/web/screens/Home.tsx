import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useRouteLoaderData } from "react-router";
import { fallbackSeed, pickFallback } from "../../copy/fallback.ts";
import { betPhrase, isBetOpen } from "../../shared/bet.ts";
import { boardStartOf, daysBetween, deadlineOf, SEASON_LAST_DAY } from "../../shared/day.ts";
import type { GoalView } from "../../shared/goal.ts";
import type { HomeView } from "../../shared/home.ts";
import type { AccountView } from "../../shared/me.ts";
import { useAskFriends } from "../askFriends.ts";
import { boardCells } from "../board.ts";
import { AiPopup } from "../components/AiPopup.tsx";
import { betDeadlineText, betSummary } from "../bet.ts";
import { BetBar } from "../components/BetParts.tsx";
import { BetsPopup } from "../components/BetsPopup.tsx";
import { Candle } from "../components/Candle.tsx";
import { ConfirmSheet } from "../components/ConfirmSheet.tsx";
import { FirstSharePopup } from "../components/FirstSharePopup.tsx";
import { hms, monthDay, seasonDday } from "../format.ts";
import { saveCardOpened } from "../cards.ts";
import { checkErrorMessage, saveCheck, saveFail } from "../check.ts";
import { fetchTodayCopy, fetchYesterdayCopy, memeOf, type CopyView } from "../copyApi.ts";
import { takeFirstShare } from "../firstShare.ts";
import { flameOf } from "../flame.ts";
import { fetchHome } from "../home.ts";
import { cardKeyOf, homeCardOf, shouldAutoOpen, type HomeCard } from "../homeCard.ts";
import { fetchResult } from "../result.ts";
import { isRevealed } from "../reveal.ts";
import { ManualCopy } from "../components/ManualCopy.tsx";
import { ShareIcon } from "../components/ShareIcon.tsx";
import { BarLogo, MenuButton, TopBar } from "../components/TopBar.tsx";
import { useToLogin } from "../useToLogin.ts";
import styles from "./Home.module.css";

/** 마감 4시간 전(= 한국 시간 밤 12시)부터는 재촉 문구를 보여준다. */
const LATE_NIGHT_MS = 4 * 60 * 60 * 1000;

/** 목표가 없으면 목표 등록으로, 로그인이 풀렸으면 로그인으로 보낸다. */
type Source = { kind: "loading" } | { kind: "ready"; home: HomeView; goal: GoalView } | { kind: "error" };

/** 오늘 결과. 해냈으면 한 줄 기록(없으면 ""), failed 는 본인이 실패로 남긴 것 */
type Today = { done: false; failed: boolean } | { done: true; failed: false; note: string };

/** 시즌이 끝난 뒤 결과 집계 상태. 못 받았으면 결과 카드가 다시 알려 주므로 ready 로 둔다. */
type ResultStatus = "loading" | "pending" | "ready";

const DAY_ICON: Record<string, string> = { success: "✓", fail: "✕", today: "·", left: "·" };
const DAY_STATE: Record<string, string> = { success: "성공", fail: "실패", today: "오늘", left: "남은 날" };

export function Home() {
	const navigate = useNavigate();
	const name = (useRouteLoaderData("session") as AccountView | undefined)?.displayName ?? "";
	const [source, setSource] = useState<Source>({ kind: "loading" });
	const seasonOver = source.kind === "ready" && source.home.today > SEASON_LAST_DAY;
	const now = useNow(!seasonOver);
	const [today, setToday] = useState<Today>({ done: false, failed: false });
	const [todayCopy, setTodayCopy] = useState<CopyView | null>(null);
	const [yesterdayCopy, setYesterdayCopy] = useState<CopyView | null>(null);
	const [note, setNote] = useState("");
	const [loadingToday, setLoadingToday] = useState(false);
	const [loadingYesterday, setLoadingYesterday] = useState(false);
	const [saving, setSaving] = useState(false);
	const [confirming, setConfirming] = useState<"success" | "fail" | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [pop, setPop] = useState(0);
	const [popupOpen, setPopupOpen] = useState(false);
	const shownCardKey = useRef<string | null>(null);
	const reopenRef = useRef<HTMLButtonElement>(null);
	const [betsOpen, setBetsOpen] = useState(false);
	const [firstShareOpen, setFirstShareOpen] = useState(false);
	const toLogin = useToLogin();
	const askFriends = useAskFriends(source.kind === "ready" ? source.goal : null, source.kind === "ready" ? source.home.shareId : null);
	// 직접 복사할 주소는 누른 버튼 쪽에만 보여준다
	const [askedIn, setAskedIn] = useState<"panel" | "popup">("panel");
	const [resultStatus, setResultStatus] = useState<ResultStatus>("loading");

	// 들어올 때 홈 데이터를 받는다. 홈 카드 문구가 아직 없으면 이어서 받는다(오늘 카드는 지난번 요청 실패, 어제 돌려까기는 다음 접속 때 공개).
	useEffect(() => {
		let alive = true;
		void fetchHome().then(async (r) => {
			if (!alive) return;
			if (!r.ok) {
				if (r.error === "unauthorized") return toLogin();
				return setSource({ kind: "error" });
			}
			const { home } = r;
			if (!home.goal) return navigate("/goal", { replace: true });
			setSource({ kind: "ready", home, goal: home.goal });
			if (takeFirstShare()) setFirstShareOpen(true);
			setYesterdayCopy(home.yesterday?.copy ?? null);
			if (home.todayCheck) {
				setToday({ done: true, failed: false, note: home.todayCheck.note ?? "" });
			} else if (home.todayFailed) {
				setToday({ done: false, failed: true });
			}
			setTodayCopy(home.todayCopy);
			const card = homeCardOf({
				today: home.today,
				todayDone: !!home.todayCheck,
				todayFailed: home.todayFailed,
				todayNote: home.todayCheck?.note ?? "",
				todayCopy: home.todayCopy,
				todayOpened: home.todayOpened,
				yesterday: home.yesterday,
			});
			await Promise.all([card && !card.copy && loadCardCopy(card), home.today > SEASON_LAST_DAY && loadResult()]);
		});

		async function loadCardCopy(card: HomeCard) {
			const isToday = card.title === "오늘의 카드";
			const setLoading = isToday ? setLoadingToday : setLoadingYesterday;
			setLoading(true);
			const copy = isToday ? await fetchTodayCopy() : await fetchYesterdayCopy(card.judgeDate);
			if (!alive) return;
			setLoading(false);
			(isToday ? setTodayCopy : setYesterdayCopy)(copy);
		}

		async function loadResult() {
			const result = await fetchResult();
			if (!alive) return;
			if (!result.ok && result.error === "unauthorized") return toLogin();
			setResultStatus(result.ok && result.view.status === "pending" ? "pending" : "ready");
		}
		return () => {
			alive = false;
		};
	}, [navigate, toLogin]);

	const ready = source.kind === "ready" ? source : null;
	const msLeft = ready ? deadlineOf(ready.home.today).getTime() - now.getTime() : Infinity;
	const card = ready
		? homeCardOf({
				today: ready.home.today,
				todayDone: today.done,
				todayFailed: today.failed,
				todayNote: today.done ? today.note : "",
				todayCopy,
				todayOpened: ready.home.todayOpened,
				yesterday: ready.home.yesterday && { ...ready.home.yesterday, copy: yesterdayCopy },
			})
		: null;
	const cardLoading = card?.title === "오늘의 카드" ? loadingToday : loadingYesterday;

	// 화면을 연 채로 판정 시각(새벽 4시)이 지나면 새 판정일 데이터로 다시 그린다.
	useEffect(() => {
		if (msLeft <= 0) window.location.reload();
	}, [msLeft]);

	// 어느 기기에서도 아직 안 연 카드(어제 돌려까기 등)는 들어오자마자 팝업으로 한 번 띄운다
	const cardKind = card?.kind;
	const cardDate = card?.judgeDate;
	const cardOpened = card?.opened ?? false;
	useEffect(() => {
		if (!cardKind || !cardDate) return;
		const cardKey = cardKeyOf({ kind: cardKind, judgeDate: cardDate });
		if (shouldAutoOpen({ cardKey, shownKey: shownCardKey.current, popupOpen, revealed: cardOpened || isRevealed(cardKind, cardDate) })) setPopupOpen(true);
		if (popupOpen) shownCardKey.current = cardKey;
	}, [cardKind, cardDate, cardOpened, popupOpen]);

	// 팝업을 연 버튼은 그사이 사라지거나 꺼져서, 닫으면 다시 보기로 포커스를 돌려준다
	useEffect(() => {
		if (!popupOpen && shownCardKey.current) reopenRef.current?.focus({ preventScroll: true });
	}, [popupOpen]);

	/** 확인 창에서 고른 오늘 결과를 저장하고 카드를 띄운다. 저장하면 되돌릴 수 없다 */
	async function settleToday(result: "success" | "fail") {
		if (saving) return;
		setConfirming(null);
		setSaving(true);
		setNotice(null);
		const saved = result === "success" ? await saveCheck(note.trim()) : { ...(await saveFail()), check: null };
		setSaving(false);
		if (!saved.ok) {
			if (saved.error === "unauthorized") return toLogin();
			return setNotice(checkErrorMessage(saved.error));
		}
		if (saved.check) {
			setToday({ done: true, failed: false, note: saved.check.note ?? "" });
			setPop((n) => n + 1);
		} else {
			setToday({ done: false, failed: true });
		}
		setLoadingToday(true);
		setPopupOpen(true);
		// 저장과 별도 요청. 실패하거나 10초(COPY_WAIT_MS)를 넘기면 공용 문구.
		const copy = await fetchTodayCopy();
		setLoadingToday(false);
		setTodayCopy(copy);
	}

	if (source.kind === "loading") return <HomePage>{null}</HomePage>;
	if (source.kind === "error") {
		return (
			<HomePage>
				<p className={styles.notice} role="alert">
					홈을 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.
				</p>
			</HomePage>
		);
	}

	const { home, goal } = source;
	// 판정일은 서버가 정한 값을 쓴다(기기 시계가 틀려도 날짜가 어긋나지 않게).
	const todayDate = home.today;
	const startDate = goal.startDate;
	const joinedDays = daysBetween(startDate, goal.endDate) + 1;
	const settled = today.done || today.failed;
	const lateNight = !settled && msLeft <= LATE_NIGHT_MS;
	const days = boardCells({ seasonStart: boardStartOf(startDate), startDate, today: todayDate, results: home.results, todayDone: today.done, todayFailed: today.failed }).filter(
		(c) => c.state !== "before",
	);
	const flame = flameOf(days.filter((d) => d.state === "success").length, joinedDays, seasonOver);
	const betLine = betSummary(home.betCounts);
	const betOpen = isBetOpen({ ...goal, today: todayDate, results: home.results, todayDone: today.done, todayFailed: today.failed });

	function askFrom(place: "panel" | "popup") {
		setAskedIn(place);
		askFriends.ask?.();
	}

	return (
		<HomePage
			today={todayDate}
			clock={
				!seasonOver && (
					// 오늘 결과를 남긴 뒤에는 같은 새벽 4시가 마감이 아니라 다음 판이 열리는 때다
					<span className={`${styles.clock} ${lateNight ? styles.hintLate : ""}`}>
						{settled ? "내일 시작까지" : "오늘 목표 마감까지"} <strong className={styles.countdown}>{hms(Math.max(0, msLeft))}</strong>
					</span>
				)
			}
		>
			<section className={styles.card} aria-label="내 목표">
				<div className={styles.cardHeader}>
					<Link to="/friends" className={styles.friends}>
						<svg viewBox="0 0 20 20" aria-hidden="true">
							<path
								d="M7.5 9.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM2 16.5c0-3 2.4-4.8 5.5-4.8s5.5 1.8 5.5 4.8M13 4a2.8 2.8 0 0 1 0 5.2M15 12.2c1.8.7 3 2.2 3 4.3"
								fill="none"
								stroke="currentColor"
								strokeWidth="1.8"
								strokeLinecap="round"
								strokeLinejoin="round"
							/>
						</svg>
						친구들
					</Link>
					<div className={`${styles.rateBadge} ${flame.percent === 100 ? styles.isDone : ""}`}>{flame.badge}</div>
				</div>

				<Candle level={flame.level} scale={flame.scale} pop={pop} />
				<p className={styles.candleCopy} aria-live="polite">
					{flame.copy}
				</p>

				<div className={styles.goalBox}>
					<div className={styles.goalLabel}>ONE GOAL</div>
					<div className={styles.goalTitle}>{goal.text}</div>
					{/* 고칠 수 있는 날(베팅 마감일까지, 아직 안 고쳤을 때)에만 보인다. 판단은 서버 값(editableToday) */}
					{goal.editableToday && !seasonOver && (
						<Link to="/goal/edit" className={styles.goalEdit}>
							목표 고치기 ›
						</Link>
					)}
				</div>

				<div className={styles.record} style={{ "--days": days.length } as CSSProperties}>
					{/* 그 사람 참여 기간만큼. 지난 날은 고칠 수 없어(소급 체크 없음) 누르는 칸이 아니다 */}
					<ol
						// 7칸이 넘으면(베타 가입자는 최대 9칸) 한 줄을 지키려고 글자와 간격을 줄인다
						className={`${styles.daysGrid} ${days.length > 7 ? styles.dense : ""}`}
						style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}
						aria-label="기록"
					>
						{days.map((d, i) => (
							<li
								key={d.date}
								className={[styles.day, d.state === "success" ? styles.success : d.state === "fail" ? styles.fail : d.state === "today" ? styles.today : ""].join(" ")}
								aria-label={`D${i + 1} ${monthDay(d.date)} ${DAY_STATE[d.state] ?? ""}`}
							>
								<span>D{i + 1}</span>
								<span className={styles.dayIcon} aria-hidden="true">
									{DAY_ICON[d.state] ?? "·"}
								</span>
							</li>
						))}
					</ol>
					<div className={styles.period} role="group" aria-label="참여 기간">
						<span>{monthDay(startDate)}</span>
						{goal.endDate !== startDate && <span>{monthDay(goal.endDate)}</span>}
					</div>
				</div>

				{today.done && today.note && !seasonOver && <p className={styles.noteDone}>“{today.note}”</p>}
				{notice && (
					<p className={styles.notice} role="alert">
						{notice}
					</p>
				)}

				{seasonOver ? (
					resultStatus === "ready" ? (
						<Link to="/card/result" className={`${styles.ctaBtn} ${flame.percent === 100 ? styles.allDone : ""}`}>
							결과 보기
						</Link>
					) : (
						<button type="button" className={styles.ctaBtn} disabled>
							{resultStatus === "pending" ? "집계 중" : "불러오는 중…"}
						</button>
					)
				) : today.done ? (
					<button type="button" className={`${styles.ctaBtn} ${styles.allDone}`} disabled>
						오늘 목표 달성 완료!
					</button>
				) : today.failed ? (
					<button type="button" className={`${styles.ctaBtn} ${styles.failed}`} disabled>
						오늘은 실패로 기록했어요
					</button>
				) : (
					<>
						<button type="button" className={styles.ctaBtn} onClick={() => setConfirming("success")} disabled={saving}>
							{saving ? "저장 중…" : "오늘 목표 달성하기"}
						</button>
						<button type="button" className={styles.failBtn} onClick={() => setConfirming("fail")} disabled={saving}>
							오늘은 실패했어요
						</button>
					</>
				)}

				{(seasonOver || lateNight) && (
					<p className={`${styles.hintText} ${lateNight ? styles.hintLate : ""}`}>{seasonOver ? "올해 챌린지 끝. 수고했어요!" : "진짜 안 할 거예요?"}</p>
				)}

				{/* 친구 베팅: AI 칭찬과 같이 미는 핵심 기능이라 카드 안에 크게 둔다. 참여 1일이면 베팅이 없다 */}
				{goal.betDeadlineDate !== null && (
					<div className={styles.betPanel}>
						<button type="button" className={styles.betSummary} onClick={() => setBetsOpen(true)}>
							<span className={styles.betHead}>
								<span className={styles.betTitle}>
									<span aria-hidden="true">🎲</span> 친구들의 베팅
								</span>
								<span className={styles.betMeta}>
									{betOpen ? `${betDeadlineText(goal.betDeadlineDate)} 마감` : "마감됨"} ›
								</span>
							</span>
							{betLine === null ? (
								<span className={styles.betEmpty}>
									{betOpen ? "내가 얼마나 해낼지 친구에게 물어봐요!" : "아무도 안 걸었어요. 베팅은 마감됐어요."}
								</span>
							) : (
								<>
									<span className={styles.betLine}>
										{betLine.before}
										<span className={styles.betStrong}>{betLine.count}</span>
										{betLine.middle}
										<span className={`${styles.betStrong} ${betLine.pick === "success" ? styles.betSuccess : styles.betFail}`}>{betPhrase(betLine.pick, joinedDays)}</span>
										{betLine.after}
									</span>
									{/* 위 글자와 같은 내용이라 읽지 않는다 */}
									<span aria-hidden="true">
										<BetBar joinedDays={joinedDays} counts={home.betCounts} />
									</span>
								</>
							)}
						</button>
						{betOpen && askFriends.ask && (
							<button type="button" className={styles.betAsk} onClick={() => askFrom("panel")}>
								<ShareIcon />
								<span>내 목표 공유하고 예측 받기</span>
							</button>
						)}
						{betOpen && askedIn === "panel" && askFriends.manualUrl && <ManualCopy url={askFriends.manualUrl} />}
					</div>
				)}
			</section>

			<nav className={styles.links} aria-label="더 보기">
				{card && !popupOpen && (
					<button ref={reopenRef} type="button" className={styles.link} onClick={() => setPopupOpen(true)}>
						{card.title === "오늘의 카드" ? "오늘" : "어제"}의 리뷰 다시 보기
					</button>
				)}
				<Link to="/history" className={styles.link}>
					이전 기록 보기
				</Link>
			</nav>
			{/* 복사했다는 안내만 토스트로. 직접 복사할 주소는 사라지면 안 돼 버튼 아래에 둔다 */}
			{askFriends.notice && (
				<p key={askFriends.notice} className={styles.toast} role="status">
					{askFriends.notice}
				</p>
			)}

			<ConfirmSheet
				open={confirming === "success"}
				title="오늘 목표 달성했어요?"
				cancelLabel="아직이에요"
				confirmLabel="네, 해냈어요"
				tone="success"
				// 한 줄 기록은 체크와 같이 보내야 해서(체크 뒤엔 못 붙임) 확인할 때 받는다
				input={
					<input
						className={styles.noteInput}
						value={note}
						onChange={(e) => setNote(e.target.value)}
						maxLength={40}
						placeholder="오늘 한 줄 기록 (선택 · 40자)"
						aria-label="오늘 한 줄 기록 (선택, 40자)"
					/>
				}
				onCancel={() => setConfirming(null)}
				onConfirm={() => void settleToday("success")}
			>
				저장하면 오늘 결과와 한 줄 기록은 바꿀 수 없어요.
			</ConfirmSheet>
			<ConfirmSheet
				open={confirming === "fail"}
				title="오늘은 실패로 할까요?"
				cancelLabel="아직 할래요"
				confirmLabel="네, 실패예요"
				tone="fail"
				onCancel={() => setConfirming(null)}
				onConfirm={() => void settleToday("fail")}
			>
				새벽 4시 전이어도 오늘은 다시 성공으로 바꿀 수 없어요.
			</ConfirmSheet>

			{firstShareOpen && betOpen && goal.betDeadlineDate !== null && askFriends.ask && (
				<FirstSharePopup
					goal={goal}
					betDeadlineDate={goal.betDeadlineDate}
					// 복사 안내와 직접 복사할 주소는 홈에서 보여 준다
					onShare={() => {
						setFirstShareOpen(false);
						askFrom("panel");
					}}
					onClose={() => setFirstShareOpen(false)}
				/>
			)}

			{betsOpen && (
				<BetsPopup
					name={name}
					goal={goal}
					today={todayDate}
					betOpen={betOpen}
					homeCounts={home.betCounts}
					// 복사 안내는 토스트로 보여 준다
					asking={{ ask: askFriends.ask && (() => askFrom("popup")), manualUrl: askedIn === "popup" ? askFriends.manualUrl : null, notice: null }}
					onClose={() => setBetsOpen(false)}
					onUnauthorized={toLogin}
				/>
			)}

			{card && popupOpen && (
				<AiPopup
					key={cardKeyOf(card)}
					kind={card.kind}
					judgeDate={card.judgeDate}
					day={daysBetween(startDate, card.judgeDate) + 1}
					text={cardLoading ? null : (card.copy?.text ?? pickFallback(card.kind, fallbackSeed(card.judgeDate), card.title === "오늘의 카드"))}
					note={card.kind === "praise" ? card.note || null : null}
					meme={card.copy ? memeOf(card.copy) : undefined}
					onReveal={() => saveCardOpened(card.kind, card.judgeDate)}
					onClose={() => setPopupOpen(false)}
				/>
			)}
		</HomePage>
	);
}

/** today: 서버가 정한 판정일. 받기 전에는 D-day 만 비운다. clock: 메뉴 버튼 옆 남은 시간 */
function HomePage({ today, clock, children }: { today?: string; clock?: ReactNode; children: ReactNode }) {
	return (
		<>
			<TopBar
				left={<BarLogo>{today && seasonDday(today)}</BarLogo>}
				right={
					<div className={styles.barRight}>
						{clock}
						<MenuButton />
					</div>
				}
			/>
			<main className={styles.page} aria-label="홈">
				{children}
			</main>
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
