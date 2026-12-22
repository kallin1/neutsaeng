import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import type { BetPick } from "../../shared/bet.ts";
import { boardStartOf } from "../../shared/day.ts";
import type { FriendsView, FriendView } from "../../shared/friends.ts";
import { boardCells } from "../board.ts";
import { Avatar } from "../components/Avatar.tsx";
import { BottomSheet, SheetText, SheetTitle } from "../components/BottomSheet.tsx";
import { Card } from "../components/Card.tsx";
import { OutlineButton } from "../components/OutlineButton.tsx";
import { PrimaryButton } from "../components/PrimaryButton.tsx";
import type { DayState } from "../components/RecordBoard.tsx";
import { Screen } from "../components/Screen.tsx";
import { TextButton } from "../components/TextButton.tsx";
import { devToolsEnabled } from "../copyApi.ts";
import { fetchFriends, friendStatus, hasRevealCandidates, revealErrorMessage, revealGoal } from "../friends.ts";
import { fetchGoal } from "../goal.ts";
import { FRIENDS_TODAY, friends as mockFriends } from "../mock.ts";
import styles from "./Friends.module.css";

const DOT_TEXT: Record<DayState, string> = { success: "성공", fail: "실패", today: "오늘", left: "남음", before: "시작 전" };
const PICK_LABEL: Record<BetPick, string> = { success: "성공", fail: "실패" };
const PICK_TONE: Record<BetPick, string | undefined> = { success: styles.pinkText, fail: styles.orangeText };

/** hasGoal: 내 목표가 있어야 공개할 수 있다. 로컬 개발에서 목록을 못 받으면 시안 예시로 그린다. */
type Source =
	| { kind: "loading" }
	| { kind: "ready"; view: FriendsView; hasGoal: boolean; mock: boolean }
	| { kind: "error" };

/** 친구들: 공유 링크로 오간 사람(내가 목표를 볼 수 있는 사람과 나에게 베팅한 사람) */
export function Friends() {
	const navigate = useNavigate();
	const [source, setSource] = useState<Source>({ kind: "loading" });
	const [reload, setReload] = useState(0);
	const [revealing, setRevealing] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);

	useEffect(() => {
		let alive = true;
		void Promise.all([fetchFriends(), fetchGoal()]).then(([friends, goal]) => {
			if (!alive) return;
			if (friends.ok) return setSource({ kind: "ready", view: friends.view, hasGoal: goal.ok, mock: false });
			if (devToolsEnabled) return setSource({ kind: "ready", view: mockView(), hasGoal: true, mock: true });
			if (friends.error === "unauthorized") return navigate("/login");
			setSource({ kind: "error" });
		});
		return () => {
			alive = false;
		};
	}, [navigate, reload]);

	const onRevealed = (count: number) => {
		setRevealing(false);
		setNotice(count > 0 ? `${count}명에게 내 목표를 보여 줬어요.` : "고른 사람은 이미 내 목표를 볼 수 있어요.");
		setReload((n) => n + 1);
	};

	return (
		<Screen label="친구들">
			<TextButton to="/home" variant="back">
				← 홈
			</TextButton>
			<div className={styles.head}>
				<h1 className={styles.title}>친구들</h1>
				<p className={styles.sub}>공유 링크로 오간 사람들. 베팅은 그 사람의 베팅 마감 전까지 바꿀 수 있어요.</p>
			</div>
			{source.kind === "error" && (
				<p className={styles.notice} role="alert">
					친구 목록을 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.
				</p>
			)}
			{source.kind === "ready" && (
				<>
					{notice && (
						<p className={styles.done} role="status">
							{notice}
						</p>
					)}
					{source.hasGoal ? (
						hasRevealCandidates(source.view.friends) && <OutlineButton onClick={() => setRevealing(true)}>내 목표 보여 주기</OutlineButton>
					) : (
						<p className={styles.sub}>목표를 등록하면 여기 있는 사람에게 내 목표를 보여 줄 수 있어요.</p>
					)}
					<div className={styles.list}>
						{source.view.friends.map((f) => (
							<FriendCard key={f.userId} friend={f} today={source.view.today} />
						))}
						{source.view.friends.length === 0 && <p className={styles.sub}>아직 아무도 없어요. 내 공유 링크를 보내 보세요.</p>}
					</div>
					<RevealSheet
						open={revealing}
						friends={source.view.friends}
						onClose={() => setRevealing(false)}
						onRevealed={onRevealed}
						mock={source.mock}
					/>
				</>
			)}
		</Screen>
	);
}

function FriendCard({ friend: f, today }: { friend: FriendView; today: string }) {
	const goal = f.visible;
	const status = goal ? friendStatus(goal, today) : null;
	const dots = goal
		? boardCells({
				seasonStart: boardStartOf(goal.goal.startDate),
				startDate: goal.goal.startDate,
				today,
				results: goal.results,
				todayDone: goal.todayDone,
			})
		: [];

	return (
		<Card shadow="sm" padding="12px 14px" gap={10}>
			<div className={styles.row}>
				<Avatar name={f.displayName} size="md" />
				<div className={styles.info}>
					<div className={styles.nameRow}>
						<span className={styles.name}>{f.displayName}</span>
						{status && <span className={`${styles.chip} ${styles[status.tone]}`}>{status.label}</span>}
					</div>
					{goal ? (
						<div className={styles.goalRow}>
							<span className={styles.goal}>{goal.goal.text}</span>
							<span className={styles.dots} role="img" aria-label={`진행: ${dots.map((d) => DOT_TEXT[d.state]).join(", ")}`}>
								{dots.map((d) => (
									<span key={d.date} className={`${styles.dot} ${styles[d.state]}`} />
								))}
							</span>
						</div>
					) : (
						<span className={styles.hidden}>목표는 아직 볼 수 없어요</span>
					)}
					{f.theirBet && (
						<span className={styles.theirBet}>
							나한테 <b className={PICK_TONE[f.theirBet]}>{PICK_LABEL[f.theirBet]}</b>에 걺
						</span>
					)}
				</div>
			</div>
			{goal && (
				<Link to={`/s/${goal.shareId}`} className={`${styles.action} ${goal.myBet ? styles.betDone : styles.betOpen}`}>
					{goal.myBet ? `내가 ${PICK_LABEL[goal.myBet]}에 걺 ›` : "목표 보기 ›"}
				</Link>
			)}
		</Card>
	);
}

interface RevealSheetProps {
	open: boolean;
	friends: readonly FriendView[];
	onClose: () => void;
	onRevealed: (count: number) => void;
	/** 시안 예시면 서버에 보내지 않는다. */
	mock: boolean;
}

/** 목록에서 골라 내 목표를 보여 준다. 이미 볼 수 있는 사람은 고를 수 없다. */
function RevealSheet({ open, friends, onClose, onRevealed, mock }: RevealSheetProps) {
	const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
	const [saving, setSaving] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);

	useEffect(() => {
		if (!open) return;
		setPicked(new Set());
		setNotice(null);
	}, [open]);

	const toggle = (userId: string) =>
		setPicked((prev) => {
			const next = new Set(prev);
			if (!next.delete(userId)) next.add(userId);
			return next;
		});

	const submit = async () => {
		if (saving || picked.size === 0) return;
		if (mock) return onRevealed(picked.size);
		setSaving(true);
		const result = await revealGoal([...picked]);
		setSaving(false);
		if (result.ok) return onRevealed(result.revealed);
		setNotice(revealErrorMessage(result.error));
	};

	return (
		<BottomSheet open={open} onClose={onClose} label="내 목표 보여 주기">
			<SheetTitle>내 목표 보여 주기</SheetTitle>
			<SheetText>고른 사람은 내 링크 없이도 내 목표와 기록을 볼 수 있어요. 한 번 보여 주면 되돌릴 수 없어요.</SheetText>
			<ul className={styles.pickList}>
				{friends.map((f) => (
					<li key={f.userId}>
						<label className={`${styles.pickRow} ${f.canSeeMyGoal ? styles.pickDisabled : ""}`}>
							<input
								type="checkbox"
								checked={f.canSeeMyGoal || picked.has(f.userId)}
								disabled={f.canSeeMyGoal || saving}
								onChange={() => toggle(f.userId)}
							/>
							<span className={styles.pickName}>{f.displayName}</span>
							{f.canSeeMyGoal && <span className={styles.pickNote}>이미 볼 수 있어요</span>}
						</label>
					</li>
				))}
			</ul>
			{notice && (
				<p className={styles.notice} role="alert">
					{notice}
				</p>
			)}
			<PrimaryButton size="md" onClick={() => void submit()} disabled={saving || picked.size === 0}>
				{picked.size > 0 ? `${picked.size}명에게 보여 주기` : "보여 줄 사람을 골라요"}
			</PrimaryButton>
		</BottomSheet>
	);
}

/** 로컬 개발에서 목록을 못 받을 때의 시안 예시 */
function mockView(): FriendsView {
	return {
		today: FRIENDS_TODAY,
		friends: mockFriends.map((f, i) => ({
			userId: f.id,
			displayName: f.name,
			visible: {
				shareId: f.id,
				goal: { text: f.goal, startDate: f.startDate, endDate: "2026-12-31" },
				results: f.results,
				todayDone: f.todayDone,
				myBet: f.myBet,
			},
			theirBet: i === 0 ? "success" : null,
			canSeeMyGoal: i < 2,
		})),
	};
}
