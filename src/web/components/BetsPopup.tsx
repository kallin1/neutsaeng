import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { BetsOnMe } from "../../shared/bet.ts";
import { betDeadlineNotice, betPercents, fetchBetsOnMe, isBetOpen } from "../bet.ts";
import { ManualCopy } from "./ManualCopy.tsx";
import styles from "./BetsPopup.module.css";

type Props = {
	name: string;
	goal: string;
	today: string;
	startDate: string;
	betDeadlineDate: string | null;
	/** 공유 링크가 없으면 null(버튼을 두지 않는다) */
	onAsk: (() => void) | null;
	/** 이 팝업의 버튼으로 공유하지 못했을 때 직접 복사할 주소 */
	manualUrl: string | null;
	onClose: () => void;
	/** 로그인이 풀렸을 때 */
	onUnauthorized: () => void;
};

type Source = { kind: "loading" } | { kind: "ready"; bets: BetsOnMe } | { kind: "error" };

const PICK_LABEL = { success: "성공에 걺", fail: "실패에 걺" } as const;

/** 홈 카드의 친구 베팅 패널을 누르면 뜨는 "나한테 이렇게 걸었어요"(시안). 열 때 GET /api/bets/mine 으로 받는다 */
export function BetsPopup({ name, goal, today, startDate, betDeadlineDate, onAsk, manualUrl, onClose, onUnauthorized }: Props) {
	const closeRef = useRef<HTMLButtonElement>(null);
	const [source, setSource] = useState<Source>({ kind: "loading" });
	// 닫으면 없어지는 값이라, 지난번에 열었을 때의 실패나 닫은 뒤 늦게 온 실패는 다시 열어도 안 보인다
	const [asked, setAsked] = useState(false);

	useEffect(() => {
		closeRef.current?.focus({ preventScroll: true });
		let alive = true;
		void fetchBetsOnMe().then((r) => {
			if (!alive) return;
			if (r.ok) return setSource({ kind: "ready", bets: r.bets });
			if (r.error === "unauthorized") return onUnauthorized();
			setSource({ kind: "error" });
		});
		return () => {
			alive = false;
		};
	}, [onUnauthorized]);

	useEffect(() => {
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);

	const counts = source.kind === "ready" ? source.bets.counts : { success: 0, fail: 0 };
	const bets = source.kind === "ready" ? source.bets.bets : [];
	const total = counts.success + counts.fail;
	// 아무도 안 걸었으면 시안처럼 반반으로 둔다
	const pct = total === 0 ? { success: 50, fail: 50 } : betPercents(counts);
	const deadline = betDeadlineNotice(today, startDate, betDeadlineDate);
	// 마감 뒤에는 더 걸 수 없어 묻지 않는다
	const canAsk = onAsk !== null && isBetOpen(today, betDeadlineDate);

	function ask() {
		setAsked(true);
		onAsk?.();
	}

	return createPortal(
		<div className={styles.backdrop} onClick={(e) => e.target === e.currentTarget && onClose()}>
			<div className={styles.card} role="dialog" aria-modal="true" aria-labelledby="bets-popup-title">
				<div className={styles.topRow}>
					<p className={styles.subtitle}>
						{name} · {goal}
					</p>
					<button ref={closeRef} type="button" className={styles.closeIcon} onClick={onClose} aria-label="닫기">
						<span className={styles.closeDot} aria-hidden="true">
							✕
						</span>
					</button>
				</div>

				<h2 id="bets-popup-title" className={styles.title}>
					나한테 이렇게 걸었어요
				</h2>

				<div className={styles.counters}>
					<span className={`${styles.countItem} ${styles.countSuccess}`}>
						성공 <span className={styles.mono}>{counts.success}</span>
					</span>
					<span className={`${styles.countItem} ${styles.countFail}`}>
						실패 <span className={styles.mono}>{counts.fail}</span>
					</span>
				</div>

				<div className={styles.ratioBar} role="img" aria-label={`성공 대 실패 비율 ${pct.success} 대 ${pct.fail}`}>
					<div className={styles.ratioSuccess} style={{ width: `${pct.success}%` }} />
					<div className={styles.ratioFail} style={{ width: `${pct.fail}%` }} />
				</div>

				<p className={styles.revealText}>
					{counts.fail > 0 && `실패에 건 ${counts.fail}명이 틀렸다는 걸 보여주세요. `}결과는 1/1 새벽 4시에 공개돼요.
				</p>

				{source.kind === "loading" && <p className={styles.emptyText}>불러오는 중…</p>}
				{source.kind === "error" && (
					<p className={styles.emptyText} role="alert">
						베팅을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.
					</p>
				)}
				{source.kind === "ready" && bets.length === 0 && <p className={styles.emptyText}>아직 건 친구가 없어요.</p>}
				{bets.length > 0 && (
					<ul className={styles.list}>
						{bets.map((b, i) => (
							<li key={i} className={styles.row}>
								<span className={styles.who}>
									{b.name ?? "탈퇴한 친구"}
									{/* 목표를 고치기 전에 건 베팅은 적중 계산에서 빠진다 */}
									{b.goalChanged && <span className={styles.changed}>목표 바뀜</span>}
								</span>
								<span className={`${styles.pick} ${b.pick === "success" ? styles.pickSuccess : styles.pickFail}`}>{PICK_LABEL[b.pick]}</span>
							</li>
						))}
					</ul>
				)}

				<div className={styles.infoBox}>
					<p className={styles.infoTitle}>{deadline.title}</p>
					<p className={styles.infoSub}>{deadline.text}</p>
				</div>

				{canAsk && (
					<button type="button" className={styles.shareBtn} onClick={ask}>
						<span aria-hidden="true">↗</span>
						<span>내가 성공할지 물어보기</span>
					</button>
				)}
				{canAsk && asked && manualUrl && (
					<div className={styles.manualCopy}>
						<ManualCopy url={manualUrl} />
					</div>
				)}
			</div>
		</div>,
		document.body,
	);
}
