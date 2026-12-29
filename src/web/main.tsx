import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router/dom";
import { installErrorReporting, reportError } from "./errorReport.ts";
import { watchHomeTiming } from "./homeTiming.ts";
import { router } from "./router.tsx";
import "./styles/tokens.css";
import "./styles/global.css";

installErrorReporting();
watchHomeTiming();

// 이 옵션을 주면 React 기본 콘솔 출력이 꺼져서 직접 남긴다.
const onReactError = (error: unknown) => {
	console.error(error);
	reportError(error);
};

createRoot(document.getElementById("root")!, {
	onCaughtError: onReactError,
	onUncaughtError: onReactError,
}).render(
	<StrictMode>
		<RouterProvider router={router} />
	</StrictMode>,
);
