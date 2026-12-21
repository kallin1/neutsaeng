import { useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router";
import { describeCopy, devRegenPraise, resetDev, runDevPregen } from "../copyApi.ts";
import { useMockState } from "../state.tsx";
import styles from "./DevPanel.module.css";

const ROUTES = [
	["/", "랜딩"],
	["/login", "로그인"],
	["/goal", "목표 등록"],
	["/start", "시작"],
	["/goal/edit", "목표 고치기"],
	["/home", "홈"],
	["/roast", "돌려까기"],
	["/account", "내 계정"],
	["/friends", "친구들"],
	["/bets", "나한테 건 베팅"],
	["/s/1", "공유 페이지(민지)"],
	["/card/day", "Day 카드"],
	["/card/result", "결과 카드"],
	["/card/meme", "짤 카드"],
] as const;

/** 개발용 패널(구석의 작은 DEV 버튼). import.meta.env.DEV 일 때만 그린다. */
export function DevPanel() {
	if (!import.meta.env.DEV) return null;
	return <DevPanelInner />;
}

function DevPanelInner() {
	const [open, setOpen] = useState(false);
	const { pathname } = useLocation();
	const state = useMockState();

	return (
		<div className={styles.root}>
			{open && (
				<div className={styles.panel} role="dialog" aria-label="개발용 패널">
					{pathname === "/home" && (
						<Group title="홈 상태">
							<Toggle on={state.homeScenario === "normal"} onClick={() => state.setHomeScenario("normal")}>
								기본
							</Toggle>
							<Toggle on={state.homeScenario === "late"} onClick={() => state.setHomeScenario("late")}>
								늦게 시작
							</Toggle>
						</Group>
					)}
					{pathname.startsWith("/s/") && (
						<Group title="공유 페이지">
							<Toggle on={state.shareState === "open"} onClick={() => state.setShareState("open")}>
								베팅 열림
							</Toggle>
							<Toggle on={state.shareState === "closed"} onClick={() => state.setShareState("closed")}>
								마감 후
							</Toggle>
						</Group>
					)}
					<Group title="AI 문구 (로컬)">
						<Toggle on={false} onClick={() => void runDevPregen(state.goal).then(state.setDevResult)}>
							사전 생성 실행
						</Toggle>
						{(["note", "meme"] as const).map((style) => (
							<Toggle
								key={style}
								on={false}
								onClick={() =>
									void devRegenPraise(style).then((c) => {
										if (c) state.setTodayCopy(c);
										state.setDevResult(
											c ? describeCopy(c) : { label: "다시 만들기 실패", detail: "한 줄 기록을 쓰고 완료한 뒤에 눌러 주세요" },
										);
									})
								}
							>
								칭찬 다시({style === "note" ? "기록 중심" : "밈만"})
							</Toggle>
						))}
						<Toggle
							on={false}
							onClick={() =>
								void resetDev().then((r) => {
									state.setDevResult(r);
									state.setHomeScenario(state.homeScenario);
								})
							}
						>
							초기화
						</Toggle>
					</Group>
					{state.devResult && (
						<div className={styles.result} role="status">
							<div className={styles.groupTitle}>{state.devResult.label}</div>
							<div>{state.devResult.detail}</div>
						</div>
					)}
					<Group title="화면">
						{ROUTES.map(([to, label]) => (
							<Link key={to} to={to} className={to === pathname ? styles.linkOn : styles.link} onClick={() => setOpen(false)}>
								{label}
							</Link>
						))}
					</Group>
				</div>
			)}
			<button type="button" className={styles.fab} onClick={() => setOpen((v) => !v)} aria-expanded={open}>
				DEV
			</button>
		</div>
	);
}

function Group({ title, children }: { title: string; children: ReactNode }) {
	return (
		<div className={styles.group}>
			<div className={styles.groupTitle}>{title}</div>
			<div className={styles.items}>{children}</div>
		</div>
	);
}

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
	return (
		<button type="button" className={on ? styles.toggleOn : styles.toggle} aria-pressed={on} onClick={onClick}>
			{children}
		</button>
	);
}
