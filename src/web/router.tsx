import { createBrowserRouter, Navigate, Outlet, ScrollRestoration } from "react-router";
import { HomePlaceholder } from "./screens/HomePlaceholder.tsx";
import { Landing } from "./screens/Landing.tsx";
import { Login } from "./screens/Login.tsx";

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
			{ path: "/home", element: <HomePlaceholder /> },
			// 없는 주소는 / 로
			{ path: "*", element: <Navigate to="/" replace /> },
		],
	},
]);
