import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router/dom";
import { router } from "./router.tsx";
import { MockStateProvider } from "./state.tsx";
import "./styles/tokens.css";
import "./styles/global.css";

createRoot(document.getElementById("root")!).render(
	<StrictMode>
		<MockStateProvider>
			<RouterProvider router={router} />
		</MockStateProvider>
	</StrictMode>,
);
