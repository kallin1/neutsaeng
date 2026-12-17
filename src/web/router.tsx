import { createBrowserRouter, Navigate, Outlet, ScrollRestoration } from "react-router";
import { EditGoal } from "./screens/EditGoal.tsx";
import { Goal } from "./screens/Goal.tsx";
import { HomePlaceholder } from "./screens/HomePlaceholder.tsx";
import { Landing } from "./screens/Landing.tsx";
import { Login } from "./screens/Login.tsx";
import { Start } from "./screens/Start.tsx";

function Layout() {
	return (
		<>
			<Outlet />
			<ScrollRestoration />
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
			{ path: "/home", element: <HomePlaceholder /> },
			// 없는 주소는 / 로
			{ path: "*", element: <Navigate to="/" replace /> },
		],
	},
]);
