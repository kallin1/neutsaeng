import type { ComponentProps } from "react";
import styles from "./CopyCard.module.css";

export type CopyKind = "praise" | "roast";

/** 도장, 이모지, 제목은 고정 문구(시안). 본문만 AI 문구다 */
const LINES: Record<CopyKind, readonly { stamp: string; emoji: string; title: string }[]> = {
	praise: [
		{ stamp: "생존 신고 완료", emoji: "🔥", title: "기적의 인간 탄생!" },
		{ stamp: "기적의 인간", emoji: "🏆", title: "갓생 레이더 포착!" },
		{ stamp: "생존 신고 완료", emoji: "🚀", title: "촛불 화력 미쳤다!" },
	],
	roast: [
		{ stamp: "초심 증발", emoji: "💀", title: "초심이 로그아웃 했습니다" },
		{ stamp: "실패는 어제의 나", emoji: "🫠", title: "이거 실화냐?" },
		{ stamp: "초심 증발", emoji: "😮‍💨", title: "뇌: 오늘은 좀 쉬자" },
	],
};

/** 같은 날 카드는 어디서 열어도 같은 줄이 나오게 판정일로 고른다 */
export function popupLineOf(kind: CopyKind, judgeDate: string) {
	const lines = LINES[kind];
	const day = Number(judgeDate.slice(-2)) || 0;
	return lines[day % lines.length]!;
}

/** 칭찬, roast 카드의 틀. kind 가 null 이면 문구를 기다리는 중이라 바탕을 부르는 쪽이 정한다 */
export function CopyCardFrame({ kind, className = "", ...rest }: { kind: CopyKind | null } & ComponentProps<"div">) {
	return <div className={`${styles.frame} ${kind ? styles[kind] : ""} ${className}`} {...rest} />;
}

type BodyProps = {
	kind: CopyKind;
	judgeDate: string;
	text: string;
	note?: string | null;
	/** 짤 칸(위, 아래 글자). 없으면 짤 칸을 그리지 않는다 */
	meme?: { top: string; bottom: string };
	titleId?: string;
};

/** 도장, 이모지, 제목, 문구, 한 줄 기록. 홈 팝업, 이전 기록, 공유 카드가 함께 쓴다 */
export function CopyCardBody({ kind, judgeDate, text, note, meme, titleId }: BodyProps) {
	const line = popupLineOf(kind, judgeDate);
	return (
		<>
			<div className={styles.stamp} data-stamp>
				{line.stamp}
			</div>
			<span className={styles.emoji} aria-hidden="true">
				{line.emoji}
			</span>
			<h2 id={titleId} className={styles.title}>
				{line.title}
			</h2>
			{meme && <MemeSlot top={meme.top} bottom={meme.bottom} />}
			<p className={styles.msg}>{text}</p>
			{note && <p className={styles.note}>“{note}”</p>}
		</>
	);
}

type Props = Omit<BodyProps, "titleId"> & {
	goal: string;
	/** 부모 높이를 채운다(넘기는 패널에서 카드 높이를 맞춘다) */
	fill?: boolean;
};

/** 이전 기록과 공유 이미지의 카드. 홈 팝업과 같은 틀과 내용에 목표를 더한다 */
export function CopyCard({ goal, fill = false, ...body }: Props) {
	return (
		<CopyCardFrame kind={body.kind} className={`${styles.withGoal} ${fill ? styles.fill : ""}`}>
			<div className={styles.body}>
				<CopyCardBody {...body} />
			</div>
			<p className={styles.goal}>{goal}</p>
		</CopyCardFrame>
	);
}

/** 짤 이미지 자리 + 위·아래 굵은 글자 */
function MemeSlot({ top, bottom }: { top: string; bottom: string }) {
	return (
		<div className={styles.meme}>
			{/* TODO: 짤 이미지(출처·저작권 기준 미정) */}
			<div className={styles.memePicture}>짤 이미지</div>
			<div className={`${styles.memeText} ${styles.memeTop}`}>{top}</div>
			<div className={`${styles.memeText} ${styles.memeBottom}`}>{bottom}</div>
		</div>
	);
}
