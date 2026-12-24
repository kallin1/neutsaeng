import { describe, expect, it } from "vitest";
import type { CardsView } from "../shared/cards.ts";
import { historyCardsOf } from "./cards.ts";

const praise = (text: string) => ({ kind: "praise", text, source: "ai" }) as const;
const roast = (text: string) => ({ kind: "roast", text, source: "spare" }) as const;
const view = (v: Partial<CardsView>): CardsView => ({ today: "2026-12-26", startDate: "2026-12-22", goalText: "매일 기타", cards: [], pendingRoast: null, ...v });

describe("historyCardsOf", () => {
	it("받은 카드를 시간순으로 늘어놓는다(가장 최근이 끝)", () => {
		const cards = historyCardsOf(
			view({
				cards: [
					{ judgeDate: "2026-12-22", copy: praise("첫날"), note: "시작" },
					{ judgeDate: "2026-12-24", copy: roast("쉬었대요"), note: null },
				],
			}),
		);
		expect(cards).toEqual([
			{ judgeDate: "2026-12-22", kind: "praise", copy: praise("첫날"), note: "시작" },
			{ judgeDate: "2026-12-24", kind: "roast", copy: roast("쉬었대요"), note: null },
		]);
	});

	it("아직 없는 어제 돌려까기 자리는 오늘 칭찬 앞에 끼운다", () => {
		const cards = historyCardsOf(
			view({
				cards: [
					{ judgeDate: "2026-12-26", copy: praise("오늘"), note: null },
					{ judgeDate: "2026-12-23", copy: praise("지난"), note: null },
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
