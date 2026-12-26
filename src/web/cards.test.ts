import { afterEach, describe, expect, it, vi } from "vitest";
import type { CardsView } from "../shared/cards.ts";
import { historyCardsOf, saveCardOpened } from "./cards.ts";
import { isRevealed } from "./reveal.ts";

const praise = (text: string) => ({ kind: "praise", text, source: "ai" }) as const;
const roast = (text: string) => ({ kind: "roast", text, source: "spare" }) as const;
const view = (v: Partial<CardsView>): CardsView => ({ today: "2026-12-26", startDate: "2026-12-22", goalText: "매일 기타", cards: [], pendingRoast: null, ...v });

describe("historyCardsOf", () => {
	it("받은 카드를 시간순으로 늘어놓는다(가장 최근이 끝)", () => {
		const cards = historyCardsOf(
			view({
				cards: [
					{ judgeDate: "2026-12-22", copy: praise("첫날"), note: "시작", opened: false },
					{ judgeDate: "2026-12-24", copy: roast("쉬었대요"), note: null, opened: false },
				],
			}),
		);
		expect(cards).toEqual([
			{ judgeDate: "2026-12-22", kind: "praise", copy: praise("첫날"), note: "시작", opened: false },
			{ judgeDate: "2026-12-24", kind: "roast", copy: roast("쉬었대요"), note: null, opened: false },
		]);
	});

	it("아직 없는 어제 돌려까기 자리는 오늘 칭찬 앞에 끼운다", () => {
		const cards = historyCardsOf(
			view({
				cards: [
					{ judgeDate: "2026-12-26", copy: praise("오늘"), note: null, opened: false },
					{ judgeDate: "2026-12-23", copy: praise("지난"), note: null, opened: false },
				],
				pendingRoast: "2026-12-25",
			}),
		);
		expect(cards.map((c) => [c.judgeDate, c.kind, c.copy?.text ?? null])).toEqual([
			["2026-12-23", "praise", "지난"],
			["2026-12-25", "roast", null],
			["2026-12-26", "praise", "오늘"],
		]);
	});

	it("받은 카드가 없으면 빈 목록", () => {
		expect(historyCardsOf(view({}))).toEqual([]);
	});
});

describe("saveCardOpened", () => {
	afterEach(() => vi.unstubAllGlobals());

	it("서버에 남기고, 요청이 실패해도 이 기기에는 연 카드로 남는다", () => {
		const data = new Map<string, string>();
		const localStorage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
		const fetch = vi.fn().mockRejectedValue(new TypeError("offline"));
		vi.stubGlobal("window", { localStorage });
		vi.stubGlobal("fetch", fetch);
		saveCardOpened("praise", "2026-12-25");
		expect(fetch).toHaveBeenCalledWith("/api/cards/open", expect.objectContaining({ method: "POST", keepalive: true, body: '{"judgeDate":"2026-12-25","kind":"praise"}' }));
		expect(isRevealed("praise", "2026-12-25")).toBe(true);
	});
});
