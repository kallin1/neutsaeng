import { useEffect, useRef, useState } from "react";
import type { SeasonResult } from "../../shared/result.ts";
import { preloadCapture } from "../cardImage.ts";
import { Candle } from "../components/Candle.tsx";
import { ShareImageActions } from "../components/ShareImageActions.tsx";
import { flameOf } from "../flame.ts";
import { monthDay } from "../format.ts";
import { correctBetsText, fetchResult, supportersLine } from "../result.ts";
import { loadAccount } from "../session.ts";
import { needsExternalBrowser } from "../shareApi.ts";
import { CardPreview } from "./CardPreview.tsx";
import { Logo } from "../components/Logo.tsx";
import { useToLogin } from "../useToLogin.ts";
import styles from "./ResultCard.module.css";

type Source =
	| { kind: "loading" }
	| { kind: "pending" }
	| { kind: "ready"; result: SeasonResult; name: string | null }
	| { kind: "noGoal" }
	| { kind: "error" };

/** 결과 카드(1/1, 9:16, 기록이 길면 더 길게) — 시즌 결산. 라우터의 로그인 확인 밖이라 직접 세션을 확인한다. */
export function ResultCard() {
	const toLogin = useToLogin();
	const [source, setSource] = useState<Source>({ kind: "loading" });
	const cardRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		let alive = true;
		if (!needsExternalBrowser()) preloadCapture();
		// 이름은 못 받아도 결과는 보여 준다
		void Promise.all([fetchResult(), loadAccount()]).then(([r, account]) => {
			if (!alive) return;
			if (!r.ok) {
				if (r.error === "unauthorized") return toLogin();
				return setSource({ kind: r.error === "no_goal" ? "noGoal" : "error" });
			}
			setSource(r.view.status === "ready" ? { kind: "ready", result: r.view, name: account?.displayName ?? null } : { kind: "pending" });
		});
		return () => {
			alive = false;
		};
	}, [toLogin]);

	if (source.kind === "loading") return <CardPreview label="결과 카드" back plain>{null}</CardPreview>;
	if (source.kind === "pending") {
		return (
			<CardPreview label="결과 카드" back plain>
				<div className={styles.status} role="status">
					<p className={styles.statusTitle}>집계 중</p>
					<p className={styles.statusText}>1/1 새벽 4시 판정이 끝나면 결과가 나와요.</p>
				</div>
			</CardPreview>
		);
	}
	if (source.kind !== "ready") {
		return (
			<CardPreview label="결과 카드" back plain>
				<p className={styles.statusText} role="alert">
					{source.kind === "noGoal"
						? "이번 시즌에 등록한 목표가 없어요."
						: "결과를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요."}
				</p>
			</CardPreview>
		);
	}

	const { goal, startDate, endDate, successDays, joinedDays, days, comment } = source.result;
	const { name } = source;
	const correctBets = correctBetsText(source.result);
	const supporters = supportersLine(source.result);
	const flame = flameOf(successDays, joinedDays, true);

	return (
		<CardPreview label="결과 카드" back plain>
			<div ref={cardRef} className={styles.frame}>
				<div className={styles.head}>
					<Logo className={styles.logo} />
					<span className={styles.period}>
						{startDate === endDate ? monthDay(startDate) : `${monthDay(startDate)} — ${monthDay(endDate)}`}
					</span>
				</div>
				<h1 className={styles.headline}>
					2026 {name && <><span className={styles.name}>{name}</span>님의</>}
					<br />
					마지막 도전기록이 도착했어요!
				</h1>
				<div className={styles.card}>
					<Candle level={flame.level} scale={flame.scale} pop={0} />
					<div className={styles.score}>
						<span className={styles.big}>{successDays}</span>
						<span className={styles.total}>/ {joinedDays}일 성공</span>
					</div>
					<div className={styles.goal}>{goal}</div>
					<ol className={styles.log} aria-label="날짜별 기록">
						{days.map((d) => {
							const success = d.result === "success";
							return (
								<li key={d.date} className={`${styles.row} ${success ? styles.success : styles.fail}`}>
									<span className={styles.mark} role="img" aria-label={success ? "성공" : "실패"}>
										{success ? "✓" : "✕"}
									</span>
									<span className={styles.date}>{monthDay(d.date)}</span>
									{/* 성공한 날까지 "기록 없음"이면 체크를 안 한 것처럼 보인다 */}
									<span className={d.note ? styles.noteText : styles.noteEmpty}>{d.note ?? (success ? "달성" : "기록 없음")}</span>
								</li>
							);
						})}
					</ol>
					<p className={styles.closing}>{comment}</p>
					{correctBets && <p className={styles.bets}>{correctBets}</p>}
				</div>
			</div>
			{/* 친구 이름이 공유 이미지로 퍼지지 않게 찍는 범위 밖에 둔다 */}
			{supporters && (
				<p className={styles.friends}>
					<span aria-hidden="true">{supporters.emoji}</span> {supporters.text}
				</p>
			)}
			<ShareImageActions
				target={cardRef}
				fileName="neutsaeng-result-2026.png"
				alt={`${name ? `${name}님의 ` : ""}늦생 2026 결산: ${goal}, ${joinedDays}일 중 ${successDays}일 성공. ${comment.replace("\n", " ")}`}
			/>
		</CardPreview>
	);
}
