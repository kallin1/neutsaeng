import type { ComponentProps } from "react";
import { type ChatMemeId, isChatMeme } from "../../copy/chatMemes.ts";
import { MAX_COPY_LENGTH } from "../../copy/limits.ts";
import { NOTE_MAX_LENGTH } from "../../shared/check.ts";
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
	/** 짤 칸(위, 아래 글자). 없으면 짤 칸을 그리지 않는다. 문자 화면 짤이면 말풍선으로 그린다 */
	meme?: { memeId?: string; top: string; bottom: string };
	titleId?: string;
};

/** 홈 팝업의 카드 내용. 높이는 글에 맞춘다 */
export function CopyCardBody({ kind, judgeDate, ...words }: BodyProps) {
	const line = popupLineOf(kind, judgeDate);
	return (
		<>
			<CopyCardStamp line={line} />
			<CopyCardWords title={line.title} {...words} />
		</>
	);
}

/** 도장, 이모지 */
function CopyCardStamp({ line }: { line: ReturnType<typeof popupLineOf> }) {
	return (
		<>
			<div className={styles.stamp} data-stamp>
				{line.stamp}
			</div>
			<span className={styles.emoji} aria-hidden="true">
				{line.emoji}
			</span>
		</>
	);
}

/** 제목, 짤, 문구, 한 줄 기록 */
function CopyCardWords({ title, titleId, meme, text, note }: { title: string } & Omit<BodyProps, "kind" | "judgeDate">) {
	return (
		<>
			<h2 id={titleId} className={styles.title}>
				{title}
			</h2>
			{meme && (isChatMeme(meme.memeId) ? <ChatSlot id={meme.memeId} top={meme.top} bottom={meme.bottom} /> : <MemeSlot top={meme.top} bottom={meme.bottom} />)}
			<CopyCardText text={text} note={note} />
		</>
	);
}

/** 문구, 한 줄 기록 */
function CopyCardText({ text, note }: Pick<BodyProps, "text" | "note">) {
	return (
		<>
			<p className={styles.msg}>{text}</p>
			{note && <p className={styles.note}>“{note}”</p>}
		</>
	);
}

const LONGEST_TEXT = "가".repeat(MAX_COPY_LENGTH);
const LONGEST_NOTE = "가".repeat(NOTE_MAX_LENGTH);

type Props = Omit<BodyProps, "titleId"> & {
	goal: string;
	/** 부모 높이를 채운다(넘기는 패널에서 카드 높이를 맞춘다) */
	fill?: boolean;
};

/** 이전 기록과 공유 이미지의 카드. 홈 팝업과 같은 틀과 내용에 목표를 더한다 */
export function CopyCard({ goal, fill = false, kind, judgeDate, ...words }: Props) {
	const line = popupLineOf(kind, judgeDate);
	return (
		<CopyCardFrame kind={kind} className={`${styles.withGoal} ${fill ? styles.fill : ""}`}>
			<div>
				<CopyCardStamp line={line} />
			</div>
			<div className={`${styles.words} ${words.meme ? "" : styles.even}`}>
				<div>
					<CopyCardWords title={line.title} {...words} />
				</div>
				{/* 폭마다 줄 수가 달라, 가장 긴 글을 안 보이게 겹쳐 높이를 맞춘다. 짤 카드는 짤 때문에 높이가 달라 뺀다 */}
				{!words.meme && (
					<div className={styles.longest} aria-hidden="true">
						<p className={styles.title}>{line.title}</p>
						<CopyCardText text={LONGEST_TEXT} note={LONGEST_NOTE} />
					</div>
				)}
			</div>
			<p className={styles.goal}>{goal}</p>
		</CopyCardFrame>
	);
}

/** 누가 보낸 문자인지와 시각. 번복 문자는 마감(새벽 4시) 직전 1분 차이다 */
const CHAT: Record<ChatMemeId, { from: "them" | "me"; times: readonly [string, string] }> = {
	"chat-no-reply": { from: "them", times: ["오후 11:58", "오후 11:59"] },
	"chat-changed-mind": { from: "me", times: ["오전 3:58", "오전 3:59"] },
};

/** 문자 화면 짤: 말풍선 두 개 */
function ChatSlot({ id, top, bottom }: { id: ChatMemeId; top: string; bottom: string }) {
	const { from, times } = CHAT[id];
	return (
		<div className={`${styles.chat} ${from === "me" ? styles.chatMine : ""}`}>
			{[top, bottom].map((line, i) => (
				<div key={i} className={styles.chatRow}>
					<span className={styles.bubble}>{line}</span>
					<span className={styles.chatTime} aria-hidden="true">
						{times[i]}
					</span>
				</div>
			))}
		</div>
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
