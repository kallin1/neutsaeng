import { describe, expect, it } from "vitest";
import { forgetPick, rememberPick, takePick } from "./pendingPick.ts";
import type { ShareVisit } from "./shareApi.ts";
import { ONCE_LIMIT_MS, type OnceStore } from "./tabOnce.ts";

const NOW = Date.parse("2026-12-26T12:00:00+09:00");
const ID = "AbCdEfGhIjKlMnOpQr_-09";
const visitor = (over: Partial<ShareVisit> = {}): ShareVisit => ({ viewer: "noGoal", myBet: null, myBetAt: null, goalChanged: false, shareTo: null, ...over });

function memoryStore() {
	const values = new Map<string, string>();
	const store: OnceStore = {
		getItem: (k) => values.get(k) ?? null,
		setItem: (k, v) => void values.set(k, v),
		removeItem: (k) => void values.delete(k),
	};
	return { store, values };
}

describe("takePick", () => {
	it("로그인하고 돌아오면 고른 쪽을 한 번만 돌려준다", () => {
		for (const viewer of ["noGoal", "hasGoal"] as const) {
			const { store } = memoryStore();
			rememberPick(ID, "fail", NOW, store);
			expect(takePick(ID, visitor({ viewer }), true, NOW + 1000, store)).toBe("fail");
			expect(takePick(ID, visitor({ viewer }), true, NOW + 1000, store)).toBeNull();
		}
	});

	it("아직 로그인 전이거나 확인하지 못했으면 쓰지 않고 남겨 둔다", () => {
		const { store } = memoryStore();
		rememberPick(ID, "success", NOW, store);
		expect(takePick(ID, visitor({ viewer: "guest" }), true, NOW, store)).toBeNull();
		expect(takePick(ID, visitor({ viewer: "unknown" }), true, NOW, store)).toBeNull();
		expect(takePick(ID, visitor(), true, NOW, store)).toBe("success");
	});

	it("이미 건 사람이 반대쪽을 골랐으면 한 번만 돌려준다", () => {
		const { store, values } = memoryStore();
		rememberPick(ID, "fail", NOW, store);
		expect(takePick(ID, visitor({ myBet: "success" }), true, NOW, store)).toBe("fail");
		expect(values.size).toBe(0);
		expect(takePick(ID, visitor({ myBet: "success" }), true, NOW, store)).toBeNull();
	});

	it("이미 건 쪽과 같거나 마감됐거나 본인 링크거나 다른 링크면 버린다", () => {
		const cases = [
			[ID, visitor({ myBet: "fail" }), true],
			[ID, visitor({ myBet: "success" }), false],
			[ID, visitor(), false],
			[ID, visitor({ viewer: "owner" }), true],
			["ZbCdEfGhIjKlMnOpQr_-09", visitor(), true],
		] as const;
		for (const [id, visit, open] of cases) {
			const { store, values } = memoryStore();
			rememberPick(ID, "fail", NOW, store);
			expect(takePick(id, visit, open, NOW, store)).toBeNull();
			expect(values.size).toBe(0);
		}
	});

	it("10분이 지났거나 잊었거나 값이 이상하면 없다", () => {
		const { store } = memoryStore();
		rememberPick(ID, "fail", NOW, store);
		expect(takePick(ID, visitor(), true, NOW + ONCE_LIMIT_MS + 1, store)).toBeNull();
		rememberPick(ID, "fail", NOW, store);
		forgetPick(store);
		expect(takePick(ID, visitor(), true, NOW, store)).toBeNull();
		store.setItem("ns_pick", JSON.stringify({ shareId: ID, pick: "both", at: NOW }));
		expect(takePick(ID, visitor(), true, NOW, store)).toBeNull();
		expect(takePick(ID, visitor(), true, NOW, null)).toBeNull();
	});
});
