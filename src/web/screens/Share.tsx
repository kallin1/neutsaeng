import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router";
import { daysLeft, judgeDateOf } from "../../shared/day.ts";
import type { ShareView } from "../../shared/share.ts";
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

type Pick = "success" | "fail";

/**
 * 서버 데이터(real)로 그린다. 로컬 개발에서 링크가 없고 예시 친구 ID(/s/1 등)면 시안 예시(mock)로 그린다.
 * 없는 링크면 랜딩으로 보낸다.
 */
type Source =
	| { kind: "loading" }
	| { kind: "real"; share: ShareView }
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
				void recordShareView(id);
				return setSource({ kind: "real", share: r.share });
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

			{/* 베팅 현황·저장은 베팅 API 가 생기면 연결한다. 지금은 실제 데이터일 때 열린 상태로 보인다. */}
			{source.kind === "real" ? (
				<BetOpen name={page.name} next={`/s/${id}`} />
			) : shareState === "open" ? (
				// 상태가 바뀌면 고른 값도 처음으로
				<BetOpen key="open" name={page.name} deadlineNote={shareBet.deadlineNote} />
			) : (
				<BetClosed key="closed" left={page.left} />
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

/**
 * next 가 있으면(실제 공유 링크) 로그인 버튼이 로그인 뒤 이 공유 페이지로 돌아오게 보낸다.
 * 없으면(시안 예시) 로그인 없이 건 것처럼 보여준다.
 */
function BetOpen({ name, next, deadlineNote }: { name: string; next?: string; deadlineNote?: string }) {
	const [pick, setPick] = useState<Pick | null>(null);
	const [locked, setLocked] = useState(false);
	const [sheet, setSheet] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);

	const confirmMock = () => {
		setSheet(false);
		setLocked(true);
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
				{deadlineNote && <div className={styles.note}>{deadlineNote}</div>}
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
