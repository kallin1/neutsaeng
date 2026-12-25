import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { boardStartOf } from "../../shared/day.ts";
import type { BetPick } from "../../shared/bet.ts";
import type { ShareView } from "../../shared/share.ts";
import { historyIndex } from "../back.ts";
import { betDeadlineText, betErrorMessage, betPercents, isBetOpen, placeBet, type BetCounts } from "../bet.ts";
import { boardCells, type DayResult } from "../board.ts";
import { BetStats } from "../components/BetParts.tsx";
import { BottomSheet, SheetText, SheetTitle } from "../components/BottomSheet.tsx";
import { Card, CardLabel } from "../components/Card.tsx";
import { PrimaryButton } from "../components/PrimaryButton.tsx";
import { RecordBoard } from "../components/RecordBoard.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { SocialButton } from "../components/SocialButton.tsx";
import { BackButton, BarLogo, TopBar } from "../components/TopBar.tsx";
import { googleLogin, loginPath } from "../login.ts";
import { fetchShare, recordShareView } from "../shareApi.ts";
import styles from "./Share.module.css";

/** 없는 링크면 안내와 랜딩으로 가는 버튼을 보여준다. */
type Source =
	| { kind: "loading" }
	/** myBet: 내 베팅. 열람 기록 응답이 오기 전이면 undefined, 로그인 안 했으면 null. goalChanged: 고치기 전 목표에만 걸었음 */
	| { kind: "real"; share: ShareView; myBet: BetPick | null | undefined; goalChanged: boolean }
	| { kind: "missing" }
	| { kind: "error" };

/** 친구 목표 공유 페이지. 로그인 없이 열린다. */
export function Share() {
	const { id = "" } = useParams();
	const [source, setSource] = useState<Source>({ kind: "loading" });
	const [fromApp] = useState(() => historyIndex() > 0);

	useEffect(() => {
		let alive = true;
		void fetchShare(id).then((r) => {
			if (!alive) return;
			if (r.ok) {
				void recordShareView(id).then((view) => {
					if (alive) {
						setSource((s) =>
							s.kind === "real" ? { ...s, myBet: view?.myBet?.pick ?? null, goalChanged: view?.goalChanged ?? false } : s,
						);
					}
				});
				return setSource({ kind: "real", share: r.share, myBet: undefined, goalChanged: false });
			}
			setSource(r.error === "not_found" ? { kind: "missing" } : { kind: "error" });
		});
		return () => {
			alive = false;
		};
	}, [id]);

	const left = fromApp ? <BackButton fallback="/home" /> : <BarLogo />;
	if (source.kind === "loading") return <Screen label="친구 목표" variant="share" bar={<TopBar left={left} />}>{null}</Screen>;
	if (source.kind === "missing") {
		return (
			<Screen label="없는 링크" variant="share" bar={<TopBar left={left} />}>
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
			<Screen label="친구 목표" variant="share" bar={<TopBar left={left} />}>
				<p className={styles.notice} role="alert">
					목표를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.
				</p>
			</Screen>
		);
	}

	const page = realPage(source.share);
	const cells = boardCells({
		seasonStart: boardStartOf(page.startDate),
		startDate: page.startDate,
		today: page.today,
		results: page.results,
		todayDone: page.todayDone,
	});

	return (
		<Screen
			label={`${page.name}의 목표`}
			variant="share"
			bar={
				<TopBar
					left={left}
					right={
						<Link to="/" className={styles.what}>
							늦생이 뭔데?
						</Link>
					}
				/>
			}
		>
			<Card as="section" label={`${page.name}의 목표`} radius="lg" padding="18px" gap={14}>
				<div className={styles.goalHead}>
					<CardLabel>{page.name}의 목표</CardLabel>
					<div className={styles.goal}>{page.goal}</div>
				</div>
				<RecordBoard days={cells} tone="cream" size="sm" />
				<div className={styles.goalFoot}>
					<span>
						<b className={styles.left}>남은 {page.left}일</b>
					</span>
					<span className={styles.todayState}>오늘 · {page.todayDone ? "완료" : "아직"}</span>
				</div>
			</Card>

			<RealBet shareId={id} share={source.share} viewedBet={source.myBet} goalChanged={source.goalChanged} />
		</Screen>
	);
}

interface SharePage {
	name: string;
	goal: string;
	startDate: string;
	today: string;
	results: Readonly<Record<string, DayResult>>;
	todayDone: boolean;
	left: number;
}

function realPage(share: ShareView): SharePage {
	return {
		name: share.displayName,
		goal: share.goal.text,
		startDate: share.goal.startDate,
		// 판정일과 남은 날은 서버가 정한 값을 쓴다(기기 시계가 틀려도 어긋나지 않게).
		today: share.today,
		results: share.results,
		todayDone: share.todayDone,
		left: share.daysLeft,
	};
}

/** viewedBet: 열람 기록 응답의 내 베팅. 응답 전이면 undefined. goalChanged: 고치기 전 목표에만 걸었음 */
function RealBet({
	shareId,
	share,
	viewedBet,
	goalChanged,
}: {
	shareId: string;
	share: ShareView;
	viewedBet: BetPick | null | undefined;
	goalChanged: boolean;
}) {
	const [counts, setCounts] = useState(share.betCounts);
	const [saved, setSaved] = useState(viewedBet ?? null);
	const [closed, setClosed] = useState(!isBetOpen(share.today, share.betDeadlineDate));
	const placedHere = useRef(false);

	// 열람 응답이 베팅보다 늦게 오면 이번에 건 값이 더 새롭다.
	useEffect(() => {
		if (viewedBet !== undefined && !placedHere.current) setSaved(viewedBet);
	}, [viewedBet]);

	// 고친 목표에 다시 걸면 '목표 바뀜' 안내를 거둔다.
	const changed = goalChanged && !saved;
	if (closed || share.betDeadlineDate === null) return <BetClosed counts={counts} left={share.daysLeft} goalChanged={changed} />;

	const place = async (pick: BetPick): Promise<PlaceOutcome> => {
		const r = await placeBet(shareId, pick);
		if (r.ok) {
			placedHere.current = true;
			setCounts(r.placed.betCounts);
			setSaved(r.placed.bet.pick);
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
			counts={counts}
			saved={saved}
			place={place}
			next={`/s/${shareId}`}
			goalChanged={changed}
			deadlineNote={`마감 전까지 바꿀 수 있어요 · ${betDeadlineText(share.betDeadlineDate)} 마감`}
		/>
	);
}

type PlaceOutcome = "saved" | "login" | { notice: string };

interface BetOpenProps {
	name: string;
	/** 내가 건 뒤에 비율로 보여준다. */
	counts: BetCounts;
	/** 내가 지금 건 쪽 */
	saved: BetPick | null;
	place: (pick: BetPick) => Promise<PlaceOutcome>;
	/** 로그인 뒤 돌아올 공유 페이지 */
	next: string;
	/** 고치기 전 목표에만 걸었음 */
	goalChanged: boolean;
	deadlineNote: string;
}

/** 걸기 전에는 고르고 "이걸로 건다", 건 뒤에는 비율을 보여 주고 다른 쪽을 고르면 "이걸로 바꾼다". */
function BetOpen({ name, counts, saved, place, next, goalChanged, deadlineNote }: BetOpenProps) {
	const [pick, setPick] = useState<BetPick | null>(saved);
	const [busy, setBusy] = useState(false);
	const [sheet, setSheet] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);
	const percents = saved ? betPercents(counts) : null;

	// 내 베팅을 늦게 받으면, 아직 아무것도 안 골랐을 때만 그쪽을 고른 상태로.
	useEffect(() => {
		setPick((p) => p ?? saved);
	}, [saved]);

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
	const kakao = () => window.location.assign(loginPath("kakao", next));
	const google = () => {
		const target = googleLogin(navigator.userAgent, window.location.origin, next);
		if (target.kind === "navigate") window.location.assign(target.url);
		else setNotice("이 앱 안의 브라우저에서는 Google 로그인이 막혀 있어요. 메뉴에서 '다른 브라우저로 열기'를 눌러 주세요.");
	};

	return (
		<>
			<section aria-label="베팅" className={styles.bet}>
				<div className={styles.betHead}>
					<h2 className={styles.betTitle}>{name}, 끝까지 해낼까?</h2>
					<div className={styles.betSub}>하루만 빼고 다 하면 성공</div>
				</div>
				{goalChanged && <GoalChangedNote>전에 건 베팅은 기록으로만 남아요. 바뀐 목표로 다시 골라 주세요.</GoalChangedNote>}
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
							disabled={busy}
							onClick={() => setPick(side)}
						>
							<span className={styles.choiceLabel}>{side === "success" ? "성공" : "실패"}</span>
							<span className={styles.choicePct}>{percents ? `${percents[side]}%` : ""}</span>
						</button>
					))}
				</div>
			</section>

			<ScreenFooter gap="sm">
				{notice && !sheet && (
					<p className={styles.notice} role="alert">
						{notice}
					</p>
				)}
				{pick && pick !== saved && (
					<PrimaryButton size="md" onClick={() => void confirm()} disabled={busy}>
						{saved ? "이걸로 바꾼다" : "이걸로 건다"}
					</PrimaryButton>
				)}
				{saved && pick === saved && <div className={styles.lockedText}>걸었어요. 결과는 1/1에.</div>}
				<div className={styles.note}>{deadlineNote}</div>
				{/* 걸기 전에도 내 목표를 시작할 수 있게 항상 둔다 */}
				<Link to="/goal" className={styles.tryLink}>
					나도 해보기 ›
				</Link>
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

/** 내가 건 뒤 목표가 바뀌었다는 안내 */
function GoalChangedNote({ children }: { children: string }) {
	return (
		<p className={styles.goalChanged} role="status">
			<b>목표 바뀜</b> {children}
		</p>
	);
}

function BetClosed({ counts, left, goalChanged }: { counts: BetCounts; left: number; goalChanged: boolean }) {
	const navigate = useNavigate();
	const { success, fail } = counts;
	return (
		<>
			<section aria-label="베팅 결과" className={styles.result}>
				<div className={styles.betHead}>
					<h2 className={styles.betTitle}>{success + fail > 0 ? `친구 ${success + fail}명이 걸었어요` : "아무도 안 걸었어요"}</h2>
					<div className={styles.betSub}>베팅은 마감됐어요. 결과는 1/1에.</div>
				</div>
				{goalChanged && <GoalChangedNote>전에 건 베팅은 기록으로만 남아요.</GoalChangedNote>}
				<BetStats counts={counts} />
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
