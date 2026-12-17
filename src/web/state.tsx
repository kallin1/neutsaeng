import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { me } from "./mock.ts";

/** 화면 사이에서 이어지는 예시 상태(백엔드 대신). 새로고침하면 처음으로 돌아간다. */
interface MockState {
	name: string;
	goal: string;
	setName: (name: string) => void;
	setGoal: (goal: string) => void;
}

const MockStateContext = createContext<MockState | null>(null);

export function MockStateProvider({ children }: { children: ReactNode }) {
	const [name, setName] = useState(me.name);
	const [goal, setGoal] = useState(me.goal);
	const value = useMemo(() => ({ name, goal, setName, setGoal }), [name, goal]);
	return <MockStateContext value={value}>{children}</MockStateContext>;
}

export function useMockState(): MockState {
	const value = useContext(MockStateContext);
	if (!value) throw new Error("MockStateProvider 밖에서 useMockState 를 쓸 수 없습니다");
	return value;
}
