import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router";
import { daysLeft, judgeDateOf } from "../../shared/day.ts";
import type { BetPick } from "../../shared/bet.ts";
import type { ShareView } from "../../shared/share.ts";
import { betDeadlineText, betErrorMessage, betPercents, isBetOpen, placeBet, type BetCounts } from "../bet.ts";
import { boardCells, type DayResult } from "../board.ts";
import { BottomSheet, SheetText, SheetTitle } from "../components/BottomSheet.tsx";
import { Card, CardLabel } from "../components/Card.tsx";
import { PrimaryButton } from "../components/PrimaryButton.tsx";
import { RatioBar } from "../components/RatioBar.tsx";
import { RecordBoard } from "../components/RecordBoard.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { SocialButton } from "../components/SocialButton.tsx";
import { TopBar } from "../components/TopBar.tsx";
import { devToolsEnabled } from "../copyApi.ts";
import { googleLogin, loginPath } from "../login.ts";
import { friends, RELEASE_DATE, shareBet, shareScenarios, type Friend } from "../mock.ts";
import { fetchShare, recordShareView } from "../shareApi.ts";
import { useMockState } from "../state.tsx";
import styles from "./Share.module.css";

/**
 * 서버 데이터(real)로 그린다. 로컬 개발에서 링크가 없고 예시 친구 ID(/s/1 등)면 시안 예시(mock)로 그린다.
 * 없는 링크면 랜딩으로 보낸다.
 */
type Source =
	| { kind: "loading" }
	/** myBet: 내 베팅. 열람 기록 응답이 오기 전이면 undefined, 로그인 안 했으면 null */
	| { kind: "real"; share: ShareView; myBet: BetPick | null | undefined }
	| { kind: "mock"; friend: Friend }
	| { kind: "missing" }
	| { kind: "error" };

/** 친구 목표 공유 페이지. 로그인 없이 열린다. */
export function Share() {
	const { id = "" } = useParams();
	const { shareState } = useMockState();
	const [source, setSource] = useState<Source>({ kind: "loading" });

	useEffect(() => {
		let alive = true;
		void fetchShare(id).then((r) => {
			if (!alive) return;
			if (r.ok) {
				void recordShareView(id).then((view) => {
					if (alive) setSource((s) => (s.kind === "real" ? { ...s, myBet: view?.myBet?.pick ?? null } : s));
				});
				return setSource({ kind: "real", share: r.share, myBet: undefined });
			}
			const friend = devToolsEnabled ? friends.find((f) => f.id === id) : undefined;
			if (friend) return setSource({ kind: "mock", friend });
			setSource(r.error === "not_found" ? { kind: "missing" } : { kind: "error" });
		});
		return () => {
			alive = false;
		};
	}, [id]);

	if (source.kind === "loading") return <Screen label="친구 목표" variant="share">{null}</Screen>;
	if (source.kind === "missing") return <Navigate to="/" replace />;
	if (source.kind === "error") {
		return (
			<Screen label="친구 목표" variant="share">
				<p className={styles.notice} role="alert">
					목표를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.
				</p>
			</Screen>
		);
	}

	const page = source.kind === "real" ? realPage(source.share) : mockPage(source.friend, shareState);
	const cells = boardCells({
		seasonStart: page.startDate < RELEASE_DATE ? page.startDate : RELEASE_DATE,
		startDate: page.startDate,
		today: page.today,
		results: page.results,
		todayDone: page.todayDone,
	});

	return (
		<Screen label={`${page.name}의 목표`} variant="share">
			<TopBar
				size="sm"
				right={
					<Link to="/" className={styles.what}>
						늦생이 뭔데?
					</Link>
				}
			/>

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

			{source.kind === "real" ? (
				<RealBet shareId={id} share={source.share} viewedBet={source.myBet} />
			) : (
				<MockBet key={shareState} name={page.name} left={page.left} open={shareState === "open"} />
			)}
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

function mockPage(friend: Friend, shareState: keyof typeof shareScenarios): SharePage {
	const scenario = shareScenarios[shareState];
	return {
		name: friend.name,
		goal: friend.goal,
		startDate: scenario.startDate,
		today: judgeDateOf(scenario.now),
		results: scenario.results,
		todayDone: scenario.todayDone,
		left: daysLeft(scenario.now),
	};
}

/** viewedBet: 열람 기록 응답의 내 베팅. 응답 전이면 undefined */
function RealBet({ shareId, share, viewedBet }: { shareId: string; share: ShareView; viewedBet: BetPick | null | undefined }) {
	const [counts, setCounts] = useState(share.betCounts);
	const [saved, setSaved] = useState(viewedBet ?? null);
	const [closed, setClosed] = useState(!isBetOpen(share.today, share.betDeadlineDate));
	const placedHere = useRef(false);

	// 열람 응답이 베팅보다 늦게 오면 이번에 건 값이 더 새롭다.
	useEffect(() => {
		if (viewedBet !== undefined && !placedHere.current) setSaved(viewedBet);
	}, [viewedBet]);

	if (closed || share.betDeadlineDate === null) return <BetClosed counts={counts} left={share.daysLeft} />;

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
			deadlineNote={`마감 전까지 바꿀 수 있어요 · ${betDeadlineText(share.betDeadlineDate)} 마감`}
		/>
	);
}

/** 시안 예시. 로그인 없이 건 것처럼 보여준다. */
function MockBet({ name, left, open }: { name: string; left: number; open: boolean }) {
	const [saved, setSaved] = useState<BetPick | null>(null);
	if (!open) return <BetClosed counts={shareBet.closedCounts} left={left} />;
	return (
		<BetOpen
			name={name}
			counts={shareBet.openCounts}
			saved={saved}
			place={async () => "login"}
			onMockLogin={setSaved}
			deadlineNote={shareBet.deadlineNote}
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
	/** 로그인 뒤 돌아올 공유 페이지. 없으면(시안 예시) 로그인 버튼이 onMockLogin 을 부른다. */
	next?: string;
	onMockLogin?: (pick: BetPick) => void;
	deadlineNote: string;
}

/** 걸기 전에는 고르고 "이걸로 건다", 건 뒤에는 비율을 보여 주고 다른 쪽을 고르면 "이걸로 바꾼다". */
function BetOpen({ name, counts, saved, place, next, onMockLogin, deadlineNote }: BetOpenProps) {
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
	const confirmMock = () => {
		setSheet(false);
		if (pick) onMockLogin?.(pick);
	};
	// OAuth 는 제공자 화면을 거쳐 돌아오므로 fetch 가 아니라 페이지를 이동한다.
	const kakao = () => (next ? window.location.assign(loginPath("kakao", next)) : confirmMock());
	const google = () => {
		if (!next) return confirmMock();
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
				{saved && pick === saved && (
					<>
						<div className={styles.lockedText}>걸었어요. 결과는 1/1에.</div>
						<Link to="/goal" className={styles.tryLink}>
							나도 해보기 ›
						</Link>
					</>
				)}
				<div className={styles.note}>{deadlineNote}</div>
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

function BetClosed({ counts, left }: { counts: BetCounts; left: number }) {
	const navigate = useNavigate();
	const { success, fail } = counts;
	return (
		<>
			<section aria-label="베팅 결과" className={styles.result}>
				<div className={styles.betHead}>
					<h2 className={styles.betTitle}>{success + fail > 0 ? `친구 ${success + fail}명이 걸었어요` : "아무도 안 걸었어요"}</h2>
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
