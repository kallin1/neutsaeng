import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { fallbackSeed, pickFallback } from "../../copy/fallback.ts";
import { boardStartOf, daysBetween, daysLeft, deadlineOf, judgeDateOf } from "../../shared/day.ts";
import type { MeView } from "../../shared/me.ts";
import { boardCells } from "../board.ts";
import { Avatar } from "../components/Avatar.tsx";
import { Card, CardLabel } from "../components/Card.tsx";
import { OutlineButton } from "../components/OutlineButton.tsx";
import { PrimaryButton } from "../components/PrimaryButton.tsx";
import { RecordBoard } from "../components/RecordBoard.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { TextField } from "../components/TextField.tsx";
import { TopBar } from "../components/TopBar.tsx";
import { hms, monthDay, monthDayWeekday } from "../format.ts";
import { checkErrorMessage, saveCheck } from "../check.ts";
import { describeCopy, devCheck, devToolsEnabled, fetchTodayCopy } from "../copyApi.ts";
import { fetchMeView } from "../me.ts";
import { homeScenarios, me as mockMe } from "../mock.ts";
import { fetchMyShareLink, shareLink } from "../shareApi.ts";
import { useMockState } from "../state.tsx";
import { useMockNow } from "../useMockNow.ts";
import styles from "./Home.module.css";

/** 마감 4시간 전(= 한국 시간 밤 12시)부터는 재촉 문구를 보여준다. */
const LATE_NIGHT_MS = 4 * 60 * 60 * 1000;

/**
 * 서버 데이터(real)로 그린다. 로컬 개발에서 로그인·목표가 없으면 시안 예시(mock)로 그린다.
 * 운영에서 목표가 없으면 목표 등록으로, 로그인이 풀렸으면 로그인으로 보낸다.
 */
type Source = { kind: "loading" } | { kind: "real"; me: MeView } | { kind: "mock" } | { kind: "error" };

export function Home() {
	const state = useMockState();
	const navigate = useNavigate();
	const scenario = homeScenarios[state.homeScenario];
	const [source, setSource] = useState<Source>({ kind: "loading" });
	const [realClockStart] = useState(() => new Date());
	const now = useMockNow(source.kind === "mock" ? scenario.now : realClockStart);
	const [note, setNote] = useState("");
	const [loadingCopy, setLoadingCopy] = useState(false);
	const [saving, setSaving] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);
	const [sharing, setSharing] = useState(false);
	const [shareNotice, setShareNotice] = useState<string | null>(null);
	const { completeToday, resetToday, setTodayCopy, setDevResult } = state;

	// 들어올 때 홈 데이터를 받는다. 오늘 체크는 했는데 문구를 아직 못 받았으면(지난번 요청 실패) 이어서 받는다.
	useEffect(() => {
		let alive = true;
		void fetchMeView().then(async (r) => {
			if (!alive) return;
			if (r.ok && r.me.goal) {
				setSource({ kind: "real", me: r.me });
				if (!r.me.todayCheck) return resetToday();
				completeToday(r.me.todayCheck.note ?? "");
				setTodayCopy(r.me.todayCopy);
				if (r.me.todayCopy) return;
				setLoadingCopy(true);
				const copy = await fetchTodayCopy();
				if (!alive) return;
				setLoadingCopy(false);
				setTodayCopy(copy);
				return;
			}
			if (devToolsEnabled) return setSource({ kind: "mock" });
			if (r.ok) return navigate("/goal", { replace: true });
			if (r.error === "unauthorized") return navigate("/login");
			setSource({ kind: "error" });
		});
		return () => {
			alive = false;
		};
	}, [navigate, completeToday, resetToday, setTodayCopy]);

	const real = source.kind === "real" ? source.me : null;
	// 판정일은 서버가 정한 값을 쓴다(기기 시계가 틀려도 날짜가 어긋나지 않게).
	const today = real ? real.today : judgeDateOf(now);
	const startDate = real?.goal?.startDate ?? scenario.startDate;
	const msLeft = deadlineOf(today).getTime() - now.getTime();

	// 화면을 연 채로 판정 시각(새벽 4시)이 지나면 새 판정일 데이터로 다시 그린다.
	useEffect(() => {
		if (real && msLeft <= 0) window.location.reload();
	}, [real, msLeft]);

	async function complete() {
		if (saving) return;
		const trimmed = note.trim();
		setSaving(true);
		setNotice(null);
		let result = await saveCheck(trimmed);
		// 로컬에서 목표 없이 화면만 볼 때는 개발용 사용자에게 목표와 체크를 대신 채운다.
		if (!real && !result.ok && result.error === "no_goal" && devToolsEnabled && (await devCheck(state.goal, trimmed))) {
			result = { ok: true, created: true, check: { judgeDate: today, checkedAt: Date.now(), note: trimmed || null } };
		}
		setSaving(false);
		if (!result.ok) {
			if (result.error === "unauthorized") return navigate("/login");
			return setNotice(checkErrorMessage(result.error));
		}
		completeToday(result.check.note ?? "");
		setLoadingCopy(true);
		// 체크 저장과 별도 요청. 실패하면 공용 문구.
		const copy = await fetchTodayCopy();
		setLoadingCopy(false);
		setTodayCopy(copy);
		setDevResult(copy ? describeCopy(copy) : { label: "칭찬 요청 실패", detail: "공용 문구를 보여줘요" });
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

	const dayIndex = daysBetween(startDate, today) + 1;
	const lateNight = !state.todayDone && msLeft <= LATE_NIGHT_MS;
	const seasonStart = boardStartOf(startDate);
	const lateStart = startDate !== seasonStart;
	const cells = boardCells({
		seasonStart,
		startDate,
		today,
		results: real ? real.results : scenario.results,
		todayDone: state.todayDone,
	});
	const goalText = real?.goal?.text ?? state.goal;
	const name = real?.user.displayName ?? state.name;
	// 친구·베팅 수: 로컬 예시 화면(mock)일 때만 시안 값.
	const friendCount = real ? real.friendCount : mockMe.friendCount;
	const betCount = real ? real.betCount : mockMe.bettorCount;
	const showBets = real ? real.betCount > 0 : scenario.showBets;
	// 실제 데이터: 어제 실패면 링크를 보여주고, 이미 본 돌려까기가 있으면 문구도 미리 보여준다.
	const roastLink = real
		? real.yesterdayFail && { text: real.yesterdayFail.roast?.text ?? "새벽 4시 판정이 나왔어요" }
		: scenario.yesterdayRoast && { text: scenario.yesterdayRoast };

	return (
		<Screen label="홈">
			<TopBar
				right={
					<div className={styles.topRight}>
						<div className={styles.date}>{monthDayWeekday(today)}</div>
						<Link to="/account" aria-label="내 계정">
							<Avatar name={name} />
						</Link>
					</div>
				}
			/>

			<div className={styles.stats}>
				<div className={styles.dayBlock}>
					<span className={styles.dayIndex}>DAY {dayIndex}</span>
					{/* 오늘 판정일 안의 한 시각으로 센다(서버 판정일 기준) */}
					<div className={styles.daysLeft}>남은 {daysLeft(new Date(deadlineOf(today).getTime() - 1))}일</div>
				</div>
				<div className={`${styles.deadline} ${lateNight ? styles.deadlineLate : ""}`}>
					{lateNight ? "진짜 안 할 거예요?" : "새벽 4시 마감까지"}
					<br />
					<span className={styles.countdown}>{hms(Math.max(0, msLeft))}</span>
				</div>
			</div>

			<Card>
				<CardLabel>내 목표</CardLabel>
				<div className={styles.goal}>{goalText}</div>
			</Card>

			{state.todayDone ? (
				<div className={styles.praise}>
					<div className={styles.praiseLabel}>칭찬 도착</div>
					<div className={styles.praiseText}>
						{loadingCopy ? "칭찬 만드는 중…" : (state.todayCopy?.text ?? pickFallback("praise", fallbackSeed(today)))}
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
					<span className={styles.friendsCount}>{friendCount}명 ›</span>
				</Link>
				{showBets && (
					<Link to="/bets" className={styles.betsLink}>
						나한테 건 베팅 {betCount}명 ›
					</Link>
				)}
			</ScreenFooter>
		</Screen>
	);
}
