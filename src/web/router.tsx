import { createBrowserRouter, Navigate, Outlet, ScrollRestoration } from "react-router";
import { HomePlaceholder } from "./screens/HomePlaceholder.tsx";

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
			{ path: "/home", element: <HomePlaceholder /> },
			// 없는 주소는 / 로
			{ path: "*", element: <Navigate to="/" replace /> },
		],
	},
]);
