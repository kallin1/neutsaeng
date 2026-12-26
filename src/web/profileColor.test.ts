import { describe, expect, it } from "vitest";
import { PROFILE_COLOR_COUNT, profileColorOf } from "./profileColor.ts";

describe("profileColorOf", () => {
	const names = ["민수", "지영", "하늘", "코노", "늦생러", "abc", "김철수", "이영희", "바다", "구름", "별", "달", "🔥", ""];

	it("같은 이름이면 늘 같은 색이고, 번호는 준비한 색 안에 있다", () => {
		for (const name of names) {
			expect(profileColorOf(name)).toBe(profileColorOf(name));
			expect(profileColorOf(name)).toBeGreaterThanOrEqual(1);
			expect(profileColorOf(name)).toBeLessThanOrEqual(PROFILE_COLOR_COUNT);
		}
	});

	it("이름이 다르면 색이 여러 가지로 갈린다", () => {
		expect(new Set(names.map(profileColorOf)).size).toBeGreaterThanOrEqual(4);
	});
});
