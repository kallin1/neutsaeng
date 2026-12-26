import { useState } from "react";
import { shareGoalErrorMessage, shareGoalWith } from "../friends.ts";
import { OutlineButton } from "./OutlineButton.tsx";
import styles from "./ShareGoalButton.module.css";

interface Props {
	userId: string;
	name: string;
	/** 친구 목록 한 줄 안에 넣는 작은 버튼 */
	compact?: boolean;
}

/** 누르면 바로 그 친구에게 내 목표를 공유하고, 버튼 자리에 공유됐다고 적는다. 공유 화면과 친구 목록이 같이 쓴다. */
export function ShareGoalButton({ userId, name, compact = false }: Props) {
	const [state, setState] = useState<"idle" | "saving" | "done">("idle");
	const [error, setError] = useState<string | null>(null);

	const share = async () => {
		setState("saving");
		setError(null);
		const result = await shareGoalWith(userId);
		setState(result.ok ? "done" : "idle");
		if (!result.ok) setError(shareGoalErrorMessage(result.error));
	};

	if (state === "done") {
		return (
			<p className={compact ? styles.doneSmall : styles.done} role="status">
				{compact ? "공유됨" : `이제 ${name}님도 내 목표를 볼 수 있어요`}
			</p>
		);
	}
	return (
		<>
			{compact ? (
				<button
					type="button"
					className={styles.small}
					onClick={() => void share()}
					disabled={state === "saving"}
					aria-label={`${name}님에게 내 목표 공유하기`}
				>
					<span>내 목표 공유</span>
				</button>
			) : (
				<OutlineButton onClick={() => void share()} disabled={state === "saving"}>
					{name}님에게 내 목표도 공유하기
				</OutlineButton>
			)}
			{error && (
				<p className={styles.error} role="alert">
					{error}
				</p>
			)}
		</>
	);
}
