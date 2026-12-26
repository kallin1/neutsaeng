import type { CSSProperties } from "react";
import { profileColorOf } from "../profileColor.ts";
import styles from "./CandleAvatar.module.css";

/** 프로필 사진 대신 쓰는 촛불 실루엣. 사진을 올릴 수 없어 모양은 하나고 색만 이름마다 다르다 */
export function CandleAvatar({ name, size = "md" }: { name: string; size?: "sm" | "md" }) {
	return (
		<span className={`${styles.avatar} ${size === "sm" ? styles.sm : ""}`} style={{ "--profile": `var(--profile-${profileColorOf(name)})` } as CSSProperties} aria-hidden="true">
			<svg viewBox="0 0 44 44">
				<path className={styles.flame} d="M22 7C22 7 27.5 13 27.5 17C27.5 20.2 25 22 22 22C19 22 16.5 20.2 16.5 17C16.5 13 22 7 22 7Z" />
				<path className={styles.body} d="M11 44V32C11 27.6 14.6 25 19 25H25C29.4 25 33 27.6 33 32V44Z" />
			</svg>
		</span>
	);
}
