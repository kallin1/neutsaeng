import type { ReactNode } from "react";
import { Badge } from "./Badge.tsx";
import styles from "./CopyCard.module.css";

export type CopyKind = "praise" | "roast";

type Props = {
	kind: CopyKind;
	text: string;
	/** 짤 칸(위·아래 글자). 없으면 짤 칸을 그리지 않는다. */
	meme?: { top: string; bottom: string };
	/** 점선 아래 줄 */
	footer: ReactNode;
	/** big: 짤 없는 Day 카드(문구를 크게) */
	variant?: "normal" | "big";
	/** 공유 카드 틀 안에서 남은 높이를 채운다 */
	fill?: boolean;
};

const BADGE: Record<CopyKind, string> = { praise: "칭찬", roast: "돌려까기" };
const STAMP: Record<CopyKind, string> = { praise: "PASS", roast: "아쉽게도" };

/** 칭찬·돌려까기 카드. 돌려까기 화면, Day 카드, 짤 카드가 같은 틀을 쓴다. */
export function CopyCard({ kind, text, meme, footer, variant = "normal", fill = false }: Props) {
	const big = variant === "big";
	return (
		<div className={[styles.card, styles[kind], big ? styles.big : "", fill ? styles.fill : ""].join(" ")}>
			<Badge tone={kind === "praise" ? "pink" : "orange"} size={big ? "lg" : "md"}>
				{BADGE[kind]}
			</Badge>
			{meme && <MemeSlot top={meme.top} bottom={meme.bottom} />}
			<p className={big ? styles.textBig : styles.text}>{text}</p>
			<div className={big ? styles.footerBig : styles.footer}>{footer}</div>
			<div className={`${styles.stamp} ${kind === "praise" ? styles.stampPraise : styles.stampRoast}`} aria-hidden="true" data-stamp>
				{STAMP[kind]}
			</div>
		</div>
	);
}

/** 짤 이미지 자리 + 위·아래 굵은 글자 */
export function MemeSlot({ top, bottom }: { top: string; bottom: string }) {
	return (
		<div className={styles.meme}>
			{/* TODO: 짤 이미지(출처·저작권 기준 미정) */}
			<div className={styles.memePicture}>짤 이미지</div>
			<div className={`${styles.memeText} ${styles.memeTop}`}>{top}</div>
			<div className={`${styles.memeText} ${styles.memeBottom}`}>{bottom}</div>
		</div>
	);
}
