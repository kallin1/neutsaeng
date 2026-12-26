import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { useNavigate } from "react-router";
import { fallbackSeed, pickFallback } from "../../copy/fallback.ts";
import { daysBetween } from "../../shared/day.ts";
import { fetchCards, historyCardsOf, saveCardOpened, type HistoryCard } from "../cards.ts";
import { DRAG_START_PX, dragTargetIndex } from "../carousel.ts";
import { CopyCard } from "../components/CopyCard.tsx";
import { OutlineButton } from "../components/OutlineButton.tsx";
import { RevealCard, RevealControls, type RevealCardHandle } from "../components/RevealCard.tsx";
import { Screen, ScreenFooter } from "../components/Screen.tsx";
import { BackButton, TopBar } from "../components/TopBar.tsx";
import { fetchYesterdayCopy, memeOf } from "../copyApi.ts";
import { monthDay, monthDayWeekday } from "../format.ts";
import { isRevealed } from "../reveal.ts";
import { useToLogin } from "../useToLogin.ts";
import styles from "./History.module.css";

type Source = { kind: "loading" } | { kind: "ready"; startDate: string; goalText: string; cards: HistoryCard[] } | { kind: "error" };

const keyOf = (c: HistoryCard) => `${c.kind}:${c.judgeDate}`;
/** 고치기 전 목표 문구는 남아 있지 않아 이 말로 대신한다 */
const OLD_GOAL = "고치기 전 목표";
const resultOf = (c: HistoryCard) => (c.kind === "praise" ? "성공" : "실패");

/**
 * 이전 기록 보기: 받은 카드를 시간순으로 놓고 가장 최근 카드에서 연다(오른쪽으로 밀면 지난 카드).
 * 어제 돌려까기를 아직 안 받았으면 여기서 받는다
 */
export function History() {
	const navigate = useNavigate();
	const toLogin = useToLogin();
	const [source, setSource] = useState<Source>({ kind: "loading" });
	const [loadingRoast, setLoadingRoast] = useState(false);
	const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set());
	const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
	const [index, setIndex] = useState(0);
	const [dragging, setDragging] = useState(false);
	const trackRef = useRef<HTMLDivElement>(null);
	const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);
	// 끌기를 마치며 손을 뗀 곳의 클릭(카드 열기)을 막는다
	const suppressClick = useRef(false);
	const handles = useRef(new Map<string, RevealCardHandle>());
	const cardCount = source.kind === "ready" ? source.cards.length : 0;

	useEffect(() => {
		let alive = true;
		void (async () => {
			const r = await fetchCards();
			if (!alive) return;
			if (!r.ok) {
				if (r.error === "unauthorized") return toLogin();
				return setSource({ kind: "error" });
			}
			const { startDate, goalText } = r.view;
			if (!startDate || goalText === null) return navigate("/goal", { replace: true });
			const cards = historyCardsOf(r.view);
			setSource({ kind: "ready", startDate, goalText, cards });
			setIndex(Math.max(0, cards.length - 1));
			setRevealed(new Set(cards.filter((c) => c.opened || isRevealed(c.kind, c.judgeDate)).map(keyOf)));
			const pending = r.view.pendingRoast;
			if (!pending) return;
			// 사전 생성 → 없으면 생성 → 실패면 공용 문구
			setLoadingRoast(true);
			const copy = await fetchYesterdayCopy(pending);
			if (!alive) return;
			setLoadingRoast(false);
			setSource({
				kind: "ready",
				startDate,
				goalText,
				cards: cards.map((c) => (c.kind === "roast" && c.judgeDate === pending ? { ...c, copy } : c)),
			});
		})();
		return () => {
			alive = false;
		};
	}, [navigate, toLogin]);

	// 그리기 전에 가장 최근 카드(끝)로 옮겨 처음 카드가 지나가는 게 보이지 않게 한다
	useLayoutEffect(() => {
		const track = trackRef.current;
		if (track) track.scrollLeft = track.scrollWidth;
	}, [cardCount]);

	const setCardOpen = useCallback((key: string, isOpen: boolean) => {
		setOpen((s) => {
			if (s.has(key) === isOpen) return s;
			const next = new Set(s);
			if (isOpen) next.add(key);
			else next.delete(key);
			return next;
		});
	}, []);

	function onScroll() {
		const track = trackRef.current;
		if (track && track.clientWidth > 0) setIndex(Math.round(track.scrollLeft / stepOf(track)));
	}

	function goTo(i: number) {
		const track = trackRef.current;
		if (!track) return;
		const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		track.scrollTo({ left: i * stepOf(track), behavior: reduced ? "auto" : "smooth" });
	}

	function onPointerDown(e: PointerEvent<HTMLDivElement>) {
		suppressClick.current = false;
		if (e.pointerType !== "mouse" || e.button !== 0) return;
		drag.current = { x: e.clientX, left: e.currentTarget.scrollLeft, moved: false };
	}

	function onPointerMove(e: PointerEvent<HTMLDivElement>) {
		const d = drag.current;
		if (!d) return;
		const dx = e.clientX - d.x;
		if (!d.moved) {
			if (Math.abs(dx) < DRAG_START_PX) return;
			d.moved = true;
			e.currentTarget.setPointerCapture(e.pointerId);
			setDragging(true);
		}
		e.currentTarget.scrollLeft = d.left - dx;
	}

	function onPointerUp(e: PointerEvent<HTMLDivElement>) {
		const d = drag.current;
		drag.current = null;
		if (!d?.moved) return;
		suppressClick.current = true;
		setDragging(false);
		const track = e.currentTarget;
		const startIndex = Math.round(d.left / stepOf(track));
		goTo(dragTargetIndex({ startIndex, dx: e.clientX - d.x, width: track.clientWidth, count: cardCount }));
	}

	function onClickCapture(e: MouseEvent<HTMLDivElement>) {
		if (!suppressClick.current) return;
		suppressClick.current = false;
		e.stopPropagation();
		e.preventDefault();
	}

	const bar = <TopBar left={<BackButton fallback="/home" />} />;
	if (source.kind === "loading") return <Screen label="이전 기록 보기" bar={bar}>{null}</Screen>;
	if (source.kind === "error") {
		return (
			<Screen label="이전 기록 보기" bar={bar}>
				<p className={styles.notice} role="alert">
					기록을 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.
				</p>
			</Screen>
		);
	}

	const { startDate, goalText, cards } = source;
	const currentIndex = Math.min(index, cards.length - 1);
	const current = cards[currentIndex];
	const beforeEdit = (c: HistoryCard) => c.judgeDate < startDate;
	const dayOf = (c: HistoryCard) => `DAY ${daysBetween(startDate, c.judgeDate) + 1}`;

	return (
		<Screen label="이전 기록 보기" bar={bar}>
			<h1 className={styles.title}>이전 기록</h1>
			{!current ? (
				<p className={styles.empty}>아직 받은 카드가 없어요.</p>
			) : (
				<div className={styles.post}>
					{/* 패널 밖에 하나만 두고 지금 보이는 카드에 맞춰 바꾼다 */}
					<div className={styles.day}>
						{!beforeEdit(current) && (
							<>
								<strong>{dayOf(current)}</strong> |{" "}
							</>
						)}
						{monthDayWeekday(current.judgeDate)}
					</div>
					<div className={styles.frame}>
						<div
							ref={trackRef}
							className={`${styles.track} ${dragging ? styles.dragging : ""}`}
							onScroll={onScroll}
							onPointerDown={onPointerDown}
							onPointerMove={onPointerMove}
							onPointerUp={onPointerUp}
							onPointerCancel={onPointerUp}
							onClickCapture={onClickCapture}
							onDragStart={(e) => e.preventDefault()}
							// 키보드로도 화살표로 넘길 수 있게 포커스를 받는다
							tabIndex={0}
							role="region"
							aria-roledescription="carousel"
							aria-label="받은 카드"
						>
							{cards.map((c, i) => {
								const key = keyOf(c);
								const loading = c.copy === null && loadingRoast;
								return (
									<div
										key={key}
										className={styles.slide}
										role="group"
										aria-roledescription="slide"
										aria-label={`${monthDayWeekday(c.judgeDate)} ${beforeEdit(c) ? OLD_GOAL : dayOf(c)} ${resultOf(c)}`}
									>
										<RevealCard
											kind={c.kind}
											dayLabel={beforeEdit(c) ? monthDay(c.judgeDate) : dayOf(c)}
											ready={!loading}
											revealed={revealed.has(key)}
											onReveal={() => {
												saveCardOpened(c.kind, c.judgeDate);
												setRevealed((s) => new Set(s).add(key));
											}}
											controls={false}
											fill
											ref={(h) => {
												if (h) handles.current.set(key, h);
												else handles.current.delete(key);
											}}
											onOpenChange={(isOpen) => setCardOpen(key, isOpen)}
										>
											<CopyCard
												kind={c.kind}
												judgeDate={c.judgeDate}
												goal={beforeEdit(c) ? OLD_GOAL : goalText}
												meme={c.copy ? memeOf(c.copy) : undefined}
												// 문구를 못 받으면(네트워크 오류) 공용 문구
												text={loading ? "리뷰 준비하는 중…" : (c.copy?.text ?? pickFallback(c.kind, fallbackSeed(c.judgeDate)))}
												// 실패한 날은 체크가 없어 한 줄 기록도 없다
												note={c.kind === "praise" ? c.note : null}
												fill
											/>
										</RevealCard>
									</div>
								);
							})}
						</div>
						{cards.length > 1 && (
							<>
								<button
									type="button"
									className={`${styles.arrow} ${styles.arrowPrev}`}
									onClick={() => goTo(currentIndex - 1)}
									hidden={currentIndex === 0}
									aria-label="지난 카드"
								>
									<ChevronIcon direction="prev" />
								</button>
								<button
									type="button"
									className={`${styles.arrow} ${styles.arrowNext}`}
									onClick={() => goTo(currentIndex + 1)}
									hidden={currentIndex === cards.length - 1}
									aria-label="다음 카드"
								>
									<ChevronIcon direction="next" />
								</button>
							</>
						)}
					</div>
					<RevealControls
						kind={current.kind}
						canReplay={open.has(keyOf(current))}
						onReplay={() => handles.current.get(keyOf(current))?.closeAgain()}
						center={
							cards.length > 1 ? (
								<div className={styles.dots}>
									{cards.map((c, i) => (
										<button
											key={keyOf(c)}
											type="button"
											className={styles.dot}
											onClick={() => goTo(i)}
											aria-label={`${monthDayWeekday(c.judgeDate)} 카드`}
											aria-current={c === current}
										/>
									))}
								</div>
							) : undefined
						}
					/>
				</div>
			)}
			{current && !beforeEdit(current) && (
				<ScreenFooter>
					<OutlineButton to={`/card/day?date=${current.judgeDate}`}>이 카드 공유하기</OutlineButton>
				</ScreenFooter>
			)}
		</Screen>
	);
}

/** 카드 한 장만큼 넘기는 거리(카드 너비 + 카드 사이 간격) */
function stepOf(track: HTMLElement): number {
	return track.clientWidth + (parseFloat(getComputedStyle(track).columnGap) || 0);
}

/** 카드의 검정 그림자 위에 걸쳐도 보이게 화살표를 흰색으로 그린다 */
function ChevronIcon({ direction }: { direction: "prev" | "next" }) {
	return (
		<svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
			<circle cx="14" cy="14" r="14" fill="currentColor" />
			<path
				d={direction === "prev" ? "M16 8.5 10.5 14l5.5 5.5" : "M12 8.5l5.5 5.5-5.5 5.5"}
				fill="none"
				stroke="var(--white)"
				strokeWidth="2.5"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		</svg>
	);
}
