import { type ReactNode, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { boardStartOf } from "../../shared/day.ts";
import { BET_RATE, betPhrase, isBetOpen, type BetPick } from "../../shared/bet.ts";
import { joinedDaysOf } from "../../shared/goal.ts";
import type { ShareView } from "../../shared/share.ts";
import { useAskFriends } from "../askFriends.ts";
import { historyIndex } from "../back.ts";
import { betDeadlineText, betErrorMessage, betRuleText, bettorsTitle, isBetBeforeRuleChange, placeBet, type BetCounts } from "../bet.ts";
import { boardCells, type DayResult } from "../board.ts";
import { AskFriends } from "../components/AskFriends.tsx";
import { BetCards } from "../components/BetParts.tsx";
import { BottomSheet, SheetText, SheetTitle } from "../components/BottomSheet.tsx";
import { CandleAvatar } from "../components/CandleAvatar.tsx";
import { Card, CardLabel } from "../components/Card.tsx";
import { Popup } from "../components/Popup.tsx";
import { PrimaryButton } from "../components/PrimaryButton.tsx";
import { RecordBoard } from "../components/RecordBoard.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { ShareGoalButton } from "../components/ShareGoalButton.tsx";
import { SocialButton } from "../components/SocialButton.tsx";
import { TextButton } from "../components/TextButton.tsx";
import { BackButton, BarLogo, TopBar } from "../components/TopBar.tsx";
import { googleLogin, loginPath } from "../login.ts";
import { rememberPick, takePick } from "../pendingPick.ts";
import { rememberShare, takeShareLogin } from "../pendingShare.ts";
import { forgetReturnPath } from "../returnPath.ts";
import { canStart, fetchShare, recordShareView, startDaysLeft, type ShareVisit } from "../shareApi.ts";
import styles from "./Share.module.css";

/** visit: 보는 사람과 내 베팅. 받기 전이면 null 이고, 그동안 사람마다 다른 버튼은 그리지 않는다. picked: 로그인하러 가기 전에 고른 쪽 */
type Source =
	| { kind: "loading" }
	| { kind: "real"; share: ShareView; visit: ShareVisit | null; picked: BetPick | null }
	| { kind: "missing" }
	| { kind: "error" };

/** 친구 목표 공유 페이지. 로그인 없이 열린다. */
export function Share() {
	const { id = "" } = useParams();
	const navigate = useNavigate();
	const [source, setSource] = useState<Source>({ kind: "loading" });
	const [attempt, setAttempt] = useState(0);
	const [aboutOpen, setAboutOpen] = useState(false);
	// 앱 안에서 넘어온 사람은 로그인한 사람이라 응답을 기다리지 않고 ← 를 보인다
	const [fromApp] = useState(() => historyIndex() > 0);

	useEffect(() => {
		let alive = true;
		setSource({ kind: "loading" });
		// 목표를 받은 뒤에 보내면 베팅 영역이 그만큼 늦게 뜬다
		const visiting = recordShareView(id);
		void fetchShare(id).then((r) => {
			if (!alive) return;
			if (r.ok) {
				void visiting.then((visit) => {
					if (!alive) return;
					// 로그인하러 가기 전에 "나도 목표 세우고 공유하기"를 눌렀으니, 목표가 없으면 하던 대로 목표 등록으로 보낸다
					if (takeShareLogin(id) && visit.viewer === "noGoal") return navigate("/goal");
					const picked = takePick(id, visit, isShareBetOpen(r.share));
					setSource({ kind: "real", share: r.share, visit, picked });
				});
				return setSource({ kind: "real", share: r.share, visit: null, picked: null });
			}
			setSource(r.error === "not_found" ? { kind: "missing" } : { kind: "error" });
		});
		return () => {
			alive = false;
		};
	}, [id, attempt, navigate]);

	const back = <BackButton fallback="/home" />;
	if (source.kind === "loading") return <Screen label="친구 목표" variant="share" bar={<TopBar left={fromApp && back} />}>{null}</Screen>;
	if (source.kind === "missing") {
		return (
			<Screen label="없는 링크" variant="share" bar={<TopBar left={fromApp ? back : <BarLogo to="/" />} />}>
				<p className={styles.notice} role="alert">
					없거나 지워진 링크예요.
				</p>
				<ScreenFooter>
					<PrimaryButton size="md" to="/">
						늦생 둘러보기
					</PrimaryButton>
				</ScreenFooter>
			</Screen>
		);
	}
	if (source.kind === "error") {
		return (
			<Screen label="친구 목표" variant="share" bar={<TopBar left={fromApp ? back : <BarLogo to="/" />} />}>
				<p className={styles.notice} role="alert">
					목표를 불러오지 못했어요.
				</p>
				<ScreenFooter>
					<PrimaryButton size="md" onClick={() => setAttempt((n) => n + 1)}>
						다시 불러오기
					</PrimaryButton>
					<TextButton to="/">늦생 둘러보기</TextButton>
				</ScreenFooter>
			</Screen>
		);
	}

	const { visit } = source;
	const page = realPage(source.share);
	const cells = boardCells({
		seasonStart: boardStartOf(page.startDate),
		startDate: page.startDate,
		today: page.today,
		results: page.results,
		todayDone: page.todayDone,
		todayFailed: page.todayFailed,
	});

	return (
		<Screen
			label={`${page.name}의 목표`}
			variant="share"
			bar={
				<TopBar
					left={visit ? visit.viewer === "guest" ? <BarLogo to="/" /> : back : fromApp && back}
					right={
						visit &&
						canStart(visit.viewer) && (
							<button type="button" className={styles.what} onClick={() => setAboutOpen(true)}>
								늦생이 뭔데?
							</button>
						)
					}
				/>
			}
		>
			<Card as="section" label={`${page.name}의 목표`} radius="lg" padding="18px" gap={14}>
				<div className={styles.goalHead}>
					<CandleAvatar name={page.name} size="sm" />
					<CardLabel>{page.name}의 목표</CardLabel>
					<span className={`${styles.todayState} ${page.todayDone ? styles.todayDone : page.todayFailed ? styles.todayFailed : ""}`}>
						오늘 {page.todayDone ? "완료" : page.todayFailed ? "실패" : "아직"}
					</span>
				</div>
				<div className={styles.goal}>{page.goal}</div>
				<RecordBoard days={cells} tone="cream" size="sm" />
			</Card>

			{visit &&
				(visit.viewer === "owner" ? (
					<OwnerBets shareId={id} share={source.share} />
				) : (
					<RealBet shareId={id} share={source.share} visit={visit} picked={source.picked} />
				))}
			{aboutOpen && <AboutPopup onClose={() => setAboutOpen(false)} />}
		</Screen>
	);
}

function AboutPopup({ onClose }: { onClose: () => void }) {
	return (
		<Popup title="늦생이 뭔데?" onClose={onClose}>
			<p className={styles.aboutLead}>
				'늦생'은 올해의 남은 날 동안 갓생을 살아보기 위한 연말 챌린지입니다. 친구들과의 예측, AI의 응원과 함께 짧은 갓생에 도전해 보세요.
			</p>
			<ul className={styles.about}>
				<li>목표 하나를 정하고, 했는지 매일 체크해요</li>
				<li>그날의 챌린지 결과를 AI가 리뷰해 줘요</li>
				<li>친구들은 내가 얼마나 해낼지 걸어요</li>
			</ul>
		</Popup>
	);
}

interface SharePage {
	name: string;
	goal: string;
	startDate: string;
	today: string;
	results: Readonly<Record<string, DayResult>>;
	todayDone: boolean;
	todayFailed: boolean;
}

function realPage(share: ShareView): SharePage {
	return {
		name: share.displayName,
		goal: share.goal.text,
		startDate: share.goal.startDate,
		// 판정일은 서버가 정한 값을 쓴다(기기 시계가 틀려도 어긋나지 않게).
		today: share.today,
		results: share.results,
		todayDone: share.todayDone,
		todayFailed: share.todayFailed,
	};
}

function isShareBetOpen(share: ShareView): boolean {
	return isBetOpen({ ...share, ...share.goal });
}

/** 내 링크를 직접 열었을 때: 내 목표에는 걸 수 없어 지금 베팅과 친구에게 묻는 버튼을 보인다 */
function OwnerBets({ shareId, share }: { shareId: string; share: ShareView }) {
	const askFriends = useAskFriends(share.goal, shareId);
	const { betCounts: counts, betDeadlineDate } = share;
	const joinedDays = joinedDaysOf(share.goal);
	if (betDeadlineDate === null || !isShareBetOpen(share)) return <BetClosed joinedDays={joinedDays} counts={counts} />;

	return (
		<>
			<BetBox label="지금 베팅" title={bettorsTitle(counts, true)} sub={`${betDeadlineText(betDeadlineDate)} 마감`}>
				<BetCards joinedDays={joinedDays} counts={counts} />
			</BetBox>
			<ScreenFooter gap="sm">
				<AskFriends {...askFriends} />
			</ScreenFooter>
		</>
	);
}

function RealBet({ shareId, share, visit, picked }: { shareId: string; share: ShareView; visit: ShareVisit; picked: BetPick | null }) {
	const [counts, setCounts] = useState(share.betCounts);
	const [saved, setSaved] = useState(visit.myBet);
	const [savedAt, setSavedAt] = useState(visit.myBetAt);
	const [closed, setClosed] = useState(!isShareBetOpen(share));
	const joinedDays = joinedDaysOf(share.goal);
	const startDays = startDaysLeft(visit.viewer, share.daysLeft);
	const shareGoal = visit.viewer === "hasGoal" && visit.shareTo && <ShareGoalButton userId={visit.shareTo} name={share.displayName} />;
	const onStart = () => rememberShare({ shareId, name: share.displayName });

	// 고친 목표에 다시 걸면 '목표 바뀜' 안내를 거둔다.
	const changed = visit.goalChanged && !saved;
	const ruleChanged = isBetBeforeRuleChange(savedAt);
	if (closed || share.betDeadlineDate === null) {
		return <BetClosed joinedDays={joinedDays} counts={counts} goalChanged={changed} ruleChanged={ruleChanged} startDaysLeft={startDays} onStart={onStart} shareGoal={shareGoal} />;
	}

	const place = async (pick: BetPick): Promise<PlaceOutcome> => {
		const r = await placeBet(shareId, pick);
		if (r.ok) {
			setCounts(r.placed.betCounts);
			setSaved(r.placed.bet.pick);
			setSavedAt(r.placed.bet.updatedAt);
			return "saved";
		}
		if (r.error === "unauthorized") return "login";
		if (r.error === "bet_closed") {
			setClosed(true);
			return "saved";
		}
		return { notice: betErrorMessage(r.error) };
	};

	return (
		<BetOpen
			name={share.displayName}
			joinedDays={joinedDays}
			counts={counts}
			saved={saved}
			picked={picked}
			betBefore={picked && visit.myBet}
			place={place}
			shareId={shareId}
			goalChanged={changed}
			ruleChanged={ruleChanged}
			showStart={startDays !== null}
			onStart={onStart}
			shareGoal={shareGoal}
			deadlineNote={`마감 전까지 바꿀 수 있어요 · ${betDeadlineText(share.betDeadlineDate)} 마감`}
		/>
	);
}

type PlaceOutcome = "saved" | "login" | { notice: string };

interface BetOpenProps {
	name: string;
	joinedDays: number;
	/** 내가 건 뒤에 보여 준다 */
	counts: BetCounts;
	/** 내가 지금 건 쪽 */
	saved: BetPick | null;
	/** 로그인하러 가기 전에 고른 쪽 */
	picked: BetPick | null;
	/** picked 가 있을 때만, 로그인하러 가기 전에 이미 건 쪽. 고른 쪽이 건 쪽처럼 보이지 않게 알린다 */
	betBefore: BetPick | null;
	place: (pick: BetPick) => Promise<PlaceOutcome>;
	shareId: string;
	/** 고치기 전 목표에만 걸었음 */
	goalChanged: boolean;
	/** 기준이 바뀌기 전에 걸었음 */
	ruleChanged: boolean;
	/** "나도 목표 세우고 공유하기"를 보일지 */
	showStart: boolean;
	onStart: () => void;
	/** 내 목표 공유 버튼. 베팅이 먼저라 거는 버튼보다 아래에 둔다 */
	shareGoal: ReactNode;
	deadlineNote: string;
}

/** 걸기 전에는 고르고 "이걸로 건다", 건 뒤에는 건 사람 수를 보여 주고 다른 쪽을 고르면 "이걸로 바꾼다". */
function BetOpen({ name, joinedDays, counts, saved, picked, betBefore, place, shareId, goalChanged, ruleChanged, showStart, onStart, shareGoal, deadlineNote }: BetOpenProps) {
	const [pick, setPick] = useState<BetPick | null>(picked ?? saved);
	const [busy, setBusy] = useState(false);
	const [sheet, setSheet] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);
	/** 건 쪽을 그대로 두고 있을 때(다른 쪽을 고르는 중이 아님) */
	const settled = saved !== null && pick === saved;

	const confirm = async () => {
		if (!pick || busy) return;
		setBusy(true);
		setNotice(null);
		const outcome = await place(pick);
		setBusy(false);
		if (outcome === "login") setSheet(true);
		else if (outcome !== "saved") setNotice(outcome.notice);
	};
	// OAuth 는 제공자 화면을 거쳐 돌아오므로 fetch 가 아니라 페이지를 이동한다.
	const next = `/s/${shareId}`;
	const goLogin = (url: string) => {
		if (pick) rememberPick(shareId, pick);
		// 이 화면으로 돌아오므로 전에 보던 화면은 잊는다
		forgetReturnPath();
		window.location.assign(url);
	};
	const kakao = () => goLogin(loginPath("kakao", next));
	const google = () => {
		const target = googleLogin(navigator.userAgent, window.location.origin, next);
		if (target.kind === "navigate") goLogin(target.url);
		else setNotice("이 앱 안의 브라우저에서는 Google 로그인이 막혀 있어요. 메뉴에서 '다른 브라우저로 열기'를 눌러 주세요.");
	};

	return (
		<>
			<BetBox
				label="베팅"
				title={
					settled ? (
						`${betPhrase(saved, joinedDays)}에 걸었어요!`
					) : (
						<>
							{name}, <span className={styles.betQuestion}>{joinedDays}일 동안 얼마나 해낼까?</span>
						</>
					)
				}
				sub={settled ? `지금까지 ${counts.success + counts.fail}명이 걸었어요` : betRuleText(joinedDays)}
			>
				<ChangedNotes goal={goalChanged} rule={ruleChanged} open />
				<BetCards joinedDays={joinedDays} counts={counts} choice={{ pick, saved, disabled: busy, onPick: setPick }} />
				{settled && <p className={styles.lockedText}>결과는 1/1에 확인하세요</p>}
			</BetBox>

			<ScreenFooter gap="sm">
				{notice && !sheet && (
					<p className={styles.notice} role="alert">
						{notice}
					</p>
				)}
				{betBefore && saved === betBefore && pick !== saved && (
					<div className={styles.note}>전에 {betPhrase(betBefore, joinedDays)}에 걸었어요.</div>
				)}
				{pick && pick !== saved && (
					<PrimaryButton size="md" onClick={() => void confirm()} disabled={busy}>
						{saved ? "이걸로 바꾼다" : "이걸로 건다"}
					</PrimaryButton>
				)}
				<div className={styles.note}>{deadlineNote}</div>
				{shareGoal}
				{/* 걸기 전에도 내 목표를 시작할 수 있게 둔다 */}
				{showStart && (
					<Link to="/goal" className={styles.tryLink} onClick={onStart}>
						나도 목표 세우고 공유하기 ›
					</Link>
				)}
			</ScreenFooter>

			<BottomSheet open={sheet} onClose={() => setSheet(false)} label="로그인">
				<SheetTitle>걸려면 누군지만 알려줘</SheetTitle>
				<SheetText>내 목표는 안 세워도 걸 수 있어요.</SheetText>
				{notice && (
					<p className={styles.notice} role="alert">
						{notice}
					</p>
				)}
				<SocialButton provider="kakao" onClick={kakao}>
					카카오 로그인
				</SocialButton>
				<SocialButton provider="google" onClick={google}>
					Google로 로그인
				</SocialButton>
				<button type="button" className={styles.later} onClick={() => setSheet(false)}>
					나중에
				</button>
			</BottomSheet>
		</>
	);
}

/** 베팅 상자: 제목, 그 아래 한 줄, 내용 */
function BetBox({ label, title, sub, children }: { label: string; title: ReactNode; sub: string; children: ReactNode }) {
	return (
		<section aria-label={label} className={styles.bet}>
			<div className={styles.betHead}>
				<h2 className={styles.betTitle}>{title}</h2>
				<div className={styles.betSub}>{sub}</div>
			</div>
			{children}
		</section>
	);
}

/** 내가 건 뒤 목표나 기준이 바뀌었다는 안내. 마감 전에만 다시 고를 수 있다 */
function ChangedNotes({ goal, rule, open }: { goal: boolean; rule: boolean; open: boolean }) {
	return (
		<>
			{goal && (
				<p className={styles.notice} role="status">
					<b>목표 바뀜</b> {open ? "전에 건 베팅은 기록으로만 남아요. 바뀐 목표로 다시 골라 주세요." : "전에 건 베팅은 기록으로만 남아요."}
				</p>
			)}
			{rule && (
				<p className={styles.notice} role="status">
					{`이제 참여일의 ${BET_RATE}를 기준으로 해요.`}
				</p>
			)}
		</>
	);
}

interface BetClosedProps {
	joinedDays: number;
	counts: BetCounts;
	goalChanged?: boolean;
	ruleChanged?: boolean;
	/** 지금 시작하면 남은 날. null 이면 시작 버튼을 보이지 않는다 */
	startDaysLeft?: number | null;
	onStart?: () => void;
	shareGoal?: ReactNode;
}

function BetClosed({ joinedDays, counts, goalChanged = false, ruleChanged = false, startDaysLeft = null, onStart, shareGoal }: BetClosedProps) {
	return (
		<>
			<BetBox label="베팅 결과" title={bettorsTitle(counts, false)} sub="베팅이 마감됐어요. 1/1에 결과를 확인하세요.">
				<ChangedNotes goal={goalChanged} rule={ruleChanged} open={false} />
				<BetCards joinedDays={joinedDays} counts={counts} />
			</BetBox>
			{shareGoal && <ScreenFooter gap="sm">{shareGoal}</ScreenFooter>}
			{startDaysLeft !== null && (
				<ScreenFooter gap="sm">
					<PrimaryButton size="md" to="/goal" onClick={onStart}>
						나도 목표 세우고 공유하기
					</PrimaryButton>
					<div className={styles.note}>지금 시작해도 남은 {startDaysLeft}일은 할 수 있어요</div>
				</ScreenFooter>
			)}
		</>
	);
}
