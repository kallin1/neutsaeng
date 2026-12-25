import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import type { SeasonResult } from "../../shared/result.ts";
import { preloadCapture } from "../cardImage.ts";
import { ShareImageActions } from "../components/ShareImageActions.tsx";
import { monthDay } from "../format.ts";
import { correctBetsText, fetchResult } from "../result.ts";
import { rememberReturnPath } from "../returnPath.ts";
import { needsExternalBrowser } from "../shareApi.ts";
import { CardPreview } from "./CardPreview.tsx";
import { Logo } from "../components/Logo.tsx";
import styles from "./ResultCard.module.css";

type Source =
	| { kind: "loading" }
	| { kind: "pending" }
	| { kind: "ready"; result: SeasonResult }
	| { kind: "noGoal" }
	| { kind: "error" };

/** 결과 카드(1/1, 9:16, 기록이 길면 더 길게) — 시즌 결산. 라우터의 로그인 확인 밖이라 직접 세션을 확인한다. */
export function ResultCard() {
	const navigate = useNavigate();
	const [source, setSource] = useState<Source>({ kind: "loading" });
	const cardRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		let alive = true;
		if (!needsExternalBrowser()) preloadCapture();
		void fetchResult().then((r) => {
			if (!alive) return;
			if (!r.ok) {
				if (r.error === "unauthorized") {
					rememberReturnPath("/card/result");
					return navigate("/login");
				}
				return setSource({ kind: r.error === "no_goal" ? "noGoal" : "error" });
			}
			setSource(r.view.status === "ready" ? { kind: "ready", result: r.view } : { kind: "pending" });
		});
		return () => {
			alive = false;
		};
	}, [navigate]);

	if (source.kind === "loading") return <CardPreview label="결과 카드" back>{null}</CardPreview>;
	if (source.kind === "pending") {
		return (
			<CardPreview label="결과 카드" back>
				<div className={styles.status} role="status">
					<p className={styles.statusTitle}>집계 중</p>
					<p className={styles.statusText}>1/1 새벽 4시 판정이 끝나면 결과가 나와요.</p>
				</div>
			</CardPreview>
		);
	}
	if (source.kind !== "ready") {
		return (
			<CardPreview label="결과 카드" back>
				<p className={styles.statusText} role="alert">
					{source.kind === "noGoal"
						? "이번 시즌에 등록한 목표가 없어요."
						: "결과를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요."}
				</p>
			</CardPreview>
		);
	}

	const { goal, startDate, endDate, successDays, joinedDays, days, comment } = source.result;
	const correctBets = correctBetsText(source.result);

	return (
		<CardPreview label="결과 카드" back>
			<div ref={cardRef} className={styles.frame}>
				<div className={styles.card}>
					<div className={styles.head}>
						<Logo className={styles.logo} />
						<div className={styles.tag}>2026 늦생 결산</div>
					</div>
					<div className={styles.score}>
						<div className={styles.big}>
							{successDays}
							<span className={styles.total}>/{joinedDays}</span>
						</div>
						<div className={styles.goal}>{goal}</div>
					</div>
					<div className={styles.bars} role="img" aria-label={`${joinedDays}일 중 ${successDays}일 성공`}>
						{days.map((d) => (
							<div key={d.date} className={`${styles.bar} ${d.result === "success" ? styles.success : styles.fail}`} />
						))}
					</div>
					<div className={styles.log}>
						{days.map((d) => (
							<div key={d.date} className={`${styles.row} ${d.note ? "" : styles.rowEmpty}`}>
								<span className={styles.date}>{monthDay(d.date)}</span>
								<span className={d.note ? styles.noteText : styles.noteEmpty}>{d.note ?? "기록 없음"}</span>
							</div>
						))}
					</div>
					<p className={styles.closing}>{comment}</p>
					<div className={styles.foot}>
						{correctBets && <span>{correctBets}</span>}
						<span className={styles.period}>
							{monthDay(startDate)} — {monthDay(endDate)}
						</span>
					</div>
				</div>
			</div>
			<ShareImageActions
				target={cardRef}
				fileName="neutsaeng-result-2026.png"
				alt={`늦생 2026 결산: ${goal}, ${joinedDays}일 중 ${successDays}일 성공. ${comment}`}
			/>
		</CardPreview>
	);
}
