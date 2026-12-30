import { useEffect } from "react";
import { createBrowserRouter, Navigate, Outlet, redirect, redirectDocument, replace, ScrollRestoration, useLocation, type LoaderFunctionArgs } from "react-router";
import type { AccountView } from "../shared/me.ts";
import { rememberPath } from "./back.ts";
import { isLeavingToLogin } from "./login.ts";
import { rememberReturnPath, takeReturnPath } from "./returnPath.ts";
import { Account } from "./screens/Account.tsx";
import { DayCard } from "./screens/DayCard.tsx";
import { EditGoal } from "./screens/EditGoal.tsx";
import { Friends } from "./screens/Friends.tsx";
import { Goal } from "./screens/Goal.tsx";
import { History } from "./screens/History.tsx";
import { Home } from "./screens/Home.tsx";
import { Join } from "./screens/Join.tsx";
import { Landing } from "./screens/Landing.tsx";
import { Login } from "./screens/Login.tsx";
import { MemeCards } from "./screens/MemeCards.tsx";
import { MyBets } from "./screens/MyBets.tsx";
import { Privacy } from "./screens/Privacy.tsx";
import { ResultCard } from "./screens/ResultCard.tsx";
import { Share } from "./screens/Share.tsx";
import { Start } from "./screens/Start.tsx";
import { isServerUnreachable, loadAccount } from "./session.ts";

function Layout() {
	const location = useLocation();
	useEffect(() => rememberPath(location.pathname), [location]);
	return (
		<>
			<Outlet />
			<ScrollRestoration />
		</>
	);
}

/**
 * 로그인해야 들어가는 화면. 들어올 때 한 번 확인하고, 안 했으면 로그인 화면으로.
 * 화면 이동으로는 다시 받지 않으니 이름을 바꾼 곳에서 revalidate 한다.
 */
async function requireLogin({ request }: LoaderFunctionArgs): Promise<AccountView> {
	const { pathname, search } = new URL(request.url);
	const account = await loadAccount(pathname === "/home");
	if (!account) {
		rememberReturnPath(pathname + search);
		// 서버가 막힌 것이면 로그인이 풀린 게 아니라고 알려 준다. 복구되면 다시 열었을 때 바로 홈으로 간다
		throw redirect(isServerUnreachable() ? "/login?error=unreachable" : "/login");
	}
	// 로그인하면 서버가 목표가 있는 사람은 홈, 없는 사람은 목표 등록으로 보낸다.
	// 문서째 옮겨야 돌아간 화면의 뒤로 버튼이 로그인 화면이 아니라 홈으로 간다
	const returnPath = pathname === "/home" || pathname === "/goal" ? takeReturnPath() : null;
	if (returnPath) throw redirectDocument(returnPath);
	return account;
}

/** 확인하는 동안 화면이 비어서 이만큼만 기다린다. 그리는 시간까지 1.5초를 넘기지 않게 */
const CHECK_LIMIT_MS = 1200;

/**
 * 로그인 전에만 보는 화면. 주소로 다시 연 사람에게 로그인이 풀린 것처럼 보이지 않게, 로그인했으면 홈으로.
 * 묶음에 들어올 때만 확인하고, 늦으면 그 화면을 먼저 보여준 뒤 로그인한 사람으로 확인되면 옮긴다.
 */
async function requireLogout(): Promise<null> {
	// 로그인했으면 이어서 홈을 그린다
	const checking = loadAccount(true);
	const late = new Promise<null>((resolve) => setTimeout(() => resolve(null), CHECK_LIMIT_MS));
	if (await Promise.race([checking, late])) throw replace("/home");
	void checking.then((account) => {
		if (account) leaveLoggedOutPages();
	});
	return null;
}

/** 그 사이 다른 화면으로 갔거나 소셜 로그인으로 떠나는 중이면 두고 본다 */
function leaveLoggedOutPages(): void {
	const { pathname } = router.state.navigation.location ?? router.state.location;
	if ((pathname === "/" || pathname === "/login") && !isLeavingToLogin()) void router.navigate("/home", { replace: true });
}

export const router = createBrowserRouter([
	{
		element: <Layout />,
		children: [
			{
				loader: requireLogout,
				HydrateFallback: () => null,
				children: [
					{ path: "/", element: <Landing /> },
					{ path: "/login", element: <Login /> },
				],
			},
			{ path: "/join", element: <Join /> },
			{ path: "/privacy", element: <Privacy /> },
			{
				id: "session",
				loader: requireLogin,
				HydrateFallback: () => null,
				children: [
					{ path: "/goal", element: <Goal /> },
					{ path: "/start", element: <Start /> },
					{ path: "/goal/edit", element: <EditGoal /> },
					{ path: "/home", element: <Home /> },
					{ path: "/history", element: <History /> },
					{ path: "/account", element: <Account /> },
					{ path: "/friends", element: <Friends /> },
					{ path: "/bets", element: <MyBets /> },
				],
			},
			{ path: "/s/:id", element: <Share /> },
			{ path: "/card/day", element: <DayCard /> },
			{ path: "/card/result", element: <ResultCard /> },
			{ path: "/card/meme", element: <MemeCards /> },
			// 없는 주소는 / 로
			{ path: "*", element: <Navigate to="/" replace /> },
		],
	},
]);
