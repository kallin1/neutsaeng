import { describe, expect, it } from "vitest";
import { toReport } from "./errorReport.ts";

describe("toReport", () => {
	it("메시지는 빼고 오류 이름·위치·경로만 담는다", () => {
		const e = new TypeError("목표 '매일 운동' 읽기 실패");
		e.stack = "TypeError: ...\n    at Home (https://x/assets/index-Ab12.js:1:2345)\n    at y (https://x/assets/a.js:9:9)";
		const r = toReport(e, undefined, "/home");
		expect(r).toEqual({ route: "/home", name: "TypeError", where: "https://x/assets/index-Ab12.js:1:2345" });
		expect(JSON.stringify(r)).not.toContain("매일 운동");
	});

	it("Error 가 아니면 NonError, 위치를 알면 그 위치", () => {
		expect(toReport("문자열", "a.js:1:2", "/")).toEqual({ route: "/", name: "NonError", where: "a.js:1:2" });
	});
});
