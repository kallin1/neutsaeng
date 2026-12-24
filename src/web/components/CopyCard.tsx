import styles from "./CopyCard.module.css";

export type CopyKind = "praise" | "roast";

type Props = {
	kind: CopyKind;
	/** 머리 줄에 쓰는 목표 */
	goal: string;
	text: string;
	/** 짤 칸(위·아래 글자). 없으면 짤 칸을 그리지 않는다. */
	meme?: { top: string; bottom: string };
	/** 점선 아래 한 줄 기록. 없으면 점선도 그리지 않는다 */
	note?: string | null;
	/** 공유 카드 틀 안에서 남은 높이를 채운다 */
	fill?: boolean;
	/** 공유 이미지 카드: 문구 위아래를 넉넉히 띄운다 */
	share?: boolean;
	/** 홈 카드: 크림 대신 연한 성공/실패 바탕 */
	tinted?: boolean;
};

const STAMP: Record<CopyKind, string> = { praise: "PASS", roast: "아쉽게도" };

/** 칭찬·돌려까기 카드. 돌려까기 화면, Day 카드, 짤 카드가 같은 틀을 쓴다. */
export function CopyCard({ kind, goal, text, meme, note, fill = false, share = false, tinted = false }: Props) {
	return (
		<div className={[styles.card, styles[kind], tinted ? styles.tinted : "", fill ? styles.fill : "", share ? styles.share : ""].join(" ")}>
			<div className={styles.head}>
				<p className={styles.title}>{goal}</p>
				<div className={`${styles.stamp} ${kind === "praise" ? styles.stampPraise : styles.stampRoast}`} data-stamp>
					{STAMP[kind]}
				</div>
			</div>
			{meme && <MemeSlot top={meme.top} bottom={meme.bottom} />}
			<p className={styles.text}>{text}</p>
			{note && <div className={styles.footer}>“{note}”</div>}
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
