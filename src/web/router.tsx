import { createBrowserRouter, Navigate, Outlet, ScrollRestoration } from "react-router";
import { DevPanel } from "./components/DevPanel.tsx";
import { Account } from "./screens/Account.tsx";
import { DayCard } from "./screens/DayCard.tsx";
import { EditGoal } from "./screens/EditGoal.tsx";
import { Friends } from "./screens/Friends.tsx";
import { Goal } from "./screens/Goal.tsx";
import { Home } from "./screens/Home.tsx";
import { Landing } from "./screens/Landing.tsx";
import { Login } from "./screens/Login.tsx";
import { MemeCards } from "./screens/MemeCards.tsx";
import { Placeholder } from "./screens/Placeholder.tsx";
import { ResultCard } from "./screens/ResultCard.tsx";
import { Roast } from "./screens/Roast.tsx";
import { Share } from "./screens/Share.tsx";
import { Start } from "./screens/Start.tsx";

function Layout() {
	return (
		<>
			<Outlet />
			<ScrollRestoration />
			<DevPanel />
		</>
	);
}

export const router = createBrowserRouter([
	{
		element: <Layout />,
		children: [
			{ path: "/", element: <Landing /> },
			{ path: "/login", element: <Login /> },
			{ path: "/goal", element: <Goal /> },
			{ path: "/start", element: <Start /> },
			{ path: "/goal/edit", element: <EditGoal /> },
			{ path: "/home", element: <Home /> },
			{ path: "/roast", element: <Roast /> },
			{ path: "/account", element: <Account /> },
			{ path: "/friends", element: <Friends /> },
			{ path: "/bets", element: <Placeholder title="나한테 건 베팅" /> },
			{ path: "/s/:id", element: <Share /> },
			{ path: "/card/day", element: <DayCard /> },
			{ path: "/card/result", element: <ResultCard /> },
			{ path: "/card/meme", element: <MemeCards /> },
			// 없는 주소는 / 로
			{ path: "*", element: <Navigate to="/" replace /> },
		],
	},
]);
