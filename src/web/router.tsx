import { createBrowserRouter, Navigate, Outlet, redirect, ScrollRestoration } from "react-router";
import type { AccountView } from "../shared/me.ts";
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
import { loadAccount } from "./session.ts";

function Layout() {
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
async function requireLogin(): Promise<AccountView> {
	const account = await loadAccount();
	if (!account) throw redirect("/login");
	return account;
}

export const router = createBrowserRouter([
	{
		element: <Layout />,
		children: [
			{ path: "/", element: <Landing /> },
			{ path: "/login", element: <Login /> },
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
