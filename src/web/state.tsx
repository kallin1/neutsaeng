import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { me, type HomeScenarioId, type ShareStateId } from "./mock.ts";

/** 화면 사이에서 이어지는 예시 상태(백엔드 대신). 새로고침하면 처음으로 돌아간다. */
interface MockState {
	name: string;
	goal: string;
	setName: (name: string) => void;
	setGoal: (goal: string) => void;
	/** 홈 예시 상황(개발 토글) */
	homeScenario: HomeScenarioId;
	setHomeScenario: (id: HomeScenarioId) => void;
	/** 오늘 완료했는지, 한 줄 기록 */
	todayDone: boolean;
	todayNote: string;
	completeToday: (note: string) => void;
	/** 오늘 응원한 친구 id(친구당 하루 1번) */
	cheered: ReadonlySet<string>;
	cheer: (friendId: string) => void;
	/** 공유 페이지 상태(개발 토글). 나중에는 서버 데이터로 정해진다. */
	shareState: ShareStateId;
	setShareState: (id: ShareStateId) => void;
}

const MockStateContext = createContext<MockState | null>(null);

export function MockStateProvider({ children }: { children: ReactNode }) {
	const [name, setName] = useState(me.name);
	const [goal, setGoal] = useState(me.goal);
	const [homeScenario, setScenario] = useState<HomeScenarioId>("normal");
	const [today, setToday] = useState({ done: false, note: "" });
	const [cheered, setCheered] = useState<ReadonlySet<string>>(new Set());
	const [shareState, setShareState] = useState<ShareStateId>("open");

	const value = useMemo<MockState>(
		() => ({
			name,
			goal,
			setName,
			setGoal,
			homeScenario,
			// 상황을 바꾸면 오늘 완료 상태도 처음으로
			setHomeScenario: (id) => {
				setScenario(id);
				setToday({ done: false, note: "" });
			},
			todayDone: today.done,
			todayNote: today.note,
			completeToday: (note) => setToday({ done: true, note }),
			cheered,
			cheer: (id) => setCheered((prev) => new Set(prev).add(id)),
			shareState,
			setShareState,
		}),
		[name, goal, homeScenario, today, cheered, shareState],
	);
	return <MockStateContext value={value}>{children}</MockStateContext>;
}

export function useMockState(): MockState {
	const value = useContext(MockStateContext);
	if (!value) throw new Error("MockStateProvider 밖에서 useMockState 를 쓸 수 없습니다");
	return value;
}
