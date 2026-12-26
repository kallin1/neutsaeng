import type { ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { backTarget, historyIndex } from "../back.ts";
import { Logo } from "./Logo.tsx";
import styles from "./TopBar.module.css";

/** 화면 위에 고정되는 바. 왼쪽과 오른쪽을 화면이 정한다. 비워 두면 자리만 지킨다 */
export function TopBar({ left, right }: { left?: ReactNode; right?: ReactNode }) {
	return (
		<header className={styles.bar}>
			<div>{left}</div>
			<div>{right}</div>
		</header>
	);
}

/** 누르면 홈으로 가는 로고와 그 옆 작은 글자(D-day). 홈에 들어갈 수 없는 화면은 to 로 갈 곳을 바꾼다 */
export function BarLogo({ to = "/home", children }: { to?: string; children?: ReactNode }) {
	return (
		<span className={styles.brand}>
			<Link to={to} className={styles.logoLink} aria-label="늦생 홈으로">
				<Logo className={styles.logo} />
			</Link>
			{children && <span className={styles.brandSub}>{children}</span>}
		</span>
	);
}

/** ←: 온 화면으로, 주소로 바로 열었으면 fallback 으로. blocked 는 온 화면으로 돌아가면 안 될 때 */
export function BackButton({ fallback, blocked }: { fallback: string; blocked?: boolean }) {
	const navigate = useNavigate();
	const back = () => {
		const target = backTarget({ index: historyIndex(), fallback, blocked });
		// 쌓으면 기본 화면의 ← 가 다시 이 화면으로 온다
		void (target === -1 ? navigate(-1) : navigate(target, { replace: true }));
	};
	return (
		<button type="button" className={`${styles.icon} ${styles.back}`} onClick={back} aria-label="뒤로">
			<svg viewBox="0 0 20 20" aria-hidden="true">
				<path d="M17 10H3M9 4l-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
			</svg>
		</button>
	);
}

export function MenuButton() {
	return (
		<Link to="/account" className={`${styles.icon} ${styles.menu}`} aria-label="내 계정">
			<svg viewBox="0 0 20 20" aria-hidden="true">
				<path d="M2 5h16M2 10h16M2 15h16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
			</svg>
		</Link>
	);
}
