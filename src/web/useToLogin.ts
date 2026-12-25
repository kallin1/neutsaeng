import { useCallback } from "react";
import { useNavigate } from "react-router";
import { rememberReturnPath } from "./returnPath.ts";

/** 로그인이 풀렸을 때: 보던 화면을 기억하고 로그인 화면으로. 떠난 화면을 기록에 남기면 뒤로 갈 때 다시 로그인 화면으로 넘겨진다 */
export function useToLogin(): () => void {
	const navigate = useNavigate();
	return useCallback(() => {
		rememberReturnPath(window.location.pathname + window.location.search);
		void navigate("/login", { replace: true });
	}, [navigate]);
}
