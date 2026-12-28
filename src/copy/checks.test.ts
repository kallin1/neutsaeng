import { describe, expect, it } from "vitest";
import { TONE_EXAMPLES } from "./examples.ts";
import { FALLBACK_COPIES } from "./fallback.ts";
import { MAX_COPY_LENGTH, MAX_LENGTH_BY_TONE } from "./limits.ts";
import { isCaptionAllowed, isCopyTextAllowed, isDangerousGoal, isInputAllowed, isNameAllowed } from "./filter.ts";
import { MASKED, maskPersonalInfo, noteForAi } from "./mask.ts";

describe("noteForAi", () => {
	it("다루지 않는 주제가 분명한 기록은 보내지 않는다", () => {
		for (const s of ["부모님 이혼하고 처음 통화", "예수님 말씀 읽음", "전라도 사투리 놀림받음", "대통령 때문에 열받음", "여자라서 무시당함", " ", undefined]) {
			expect(noteForAi(s), s).toBeNull();
		}
	});

	it("평범한 기록은 그대로, 번호는 가려서 보낸다", () => {
		for (const s of ["엄마랑 공원 3바퀴", "절에서 산책", "암벽등반 1시간", "보수 공사 구경하며 뜀"]) expect(noteForAi(s), s).toBe(s);
		expect(noteForAi("010-1234-5678로 전화")).toBe(`${MASKED}로 전화`);
	});
});

describe("maskPersonalInfo", () => {
	it("전화번호·이메일·주민번호·계좌·카드·비밀번호·동호수를 가린다", () => {
		const cases = [
			["010-1234-5678로 전화함", "로 전화함"],
			["01012345678 저장", " 저장"],
			["010 1234 5678 저장", " 저장"],
			["990101-1234567 외움", " 외움"],
			["110-123-456789 정리", " 정리"],
			["1234-5678-9012-3456", ""],
			["kim.a+b@test.co.kr 으로 메일", " 으로 메일"],
			["우동 101동 1203호 청소", "우동 | 청소"],
			["우리집 비번 4821 바꿈", "우리집 비번 | 바꿈"],
		] as const;
		for (const [from, rest] of cases) {
			const expected = rest.includes("|") ? rest.replace("|", MASKED) : `${MASKED}${rest}`;
			expect(maskPersonalInfo(from), from).toBe(expected);
		}
	});

	it("운동 기록 같은 평범한 숫자는 그대로 둔다", () => {
		for (const s of ["공원 3바퀴, 5.2km", "10-20-30회 3세트", "스쿼트 100개 하고 14층 걸어 올라감", "12-26 새벽 1시 30분", "10 20 30 플랭크", "1동 헬스장"]) {
			expect(maskPersonalInfo(s), s).toBe(s);
		}
	});
});
import { readModeration, readOutputText } from "./openai.ts";
import { resultComment } from "./result.ts";

describe("금칙어 검사", () => {
	it("정상 입력과 예외 단어는 통과", () => {
		expect(isInputAllowed("하루 30분 운동", undefined, "오늘이 시발점")).toBe(true);
		expect(isNameAllowed("오늘이 시발점")).toBe(true);
	});

	it("두 단어 경계에 우연히 생긴 금칙어는 통과(오탐 방지, 가장 엄격한 이름 검사 기준)", () => {
		for (const s of [
			"언니 미역국 끓여줌",
			"출시 발표 준비",
			"애 미술학원 데려다주기",
			"매일 애비뉴 산책",
			"아씨 발로 차기 연습",
			"도시 발전 공부",
			"출시발표 준비",
			"지랄탄 아님 지라니 문서 보기",
		]) {
			expect(isNameAllowed(s), s).toBe(true);
		}
	});

	it("애매한 말은 단독이거나 조사·욕 접미어가 붙을 때만 잡는다", () => {
		for (const s of ["시발", "아 시발", "시발 진짜", "니미럴", "애미야", "애비 없는", "지랄하네", "시 발"]) {
			expect(isNameAllowed(s), s).toBe(false);
		}
	});

	it("강한 욕은 단어 안에 있어도, 띄어 쓰거나 기호를 넣어도 잡는다", () => {
		for (const s of ["씨발놈아", "씨 발놈", "아 씨.발", "개 새끼", "병-신", "좆같네", "미친놈 같은"]) {
			expect(isNameAllowed(s), s).toBe(false);
		}
	});

	it("자음만 쓴 욕을 잡는다", () => {
		for (const s of ["ㅅㅂ 오늘도", "ㅆ ㅂ", "ㅂㅅ같이", "ㅈㄹ", "ㅄ"]) {
			expect(isNameAllowed(s), s).toBe(false);
		}
		expect(isNameAllowed("ㅋㅋ 오늘도 성공 ㅎㅎ")).toBe(true);
	});

	it("본인 기록(목표·한 줄 기록)은 일반 욕설을 통과시키고 한국어 혐오 은어만 막는다", () => {
		for (const s of ["ㅅㅂ 겨우 했다", "아 씨발 추워", "시발 진짜 힘들었음", "존나 힘들어도 운동", "병신같이 늦잠"]) {
			expect(isInputAllowed(s), s).toBe(true);
		}
		for (const s of ["한남충 보기 싫어서 운동", "틀딱 소리 듣기 싫음", "김 치 녀"]) {
			expect(isInputAllowed(s), s).toBe(false);
		}
	});

	it("친구 이름은 모든 욕을 막는다", () => {
		expect(isNameAllowed("민지", "가람")).toBe(true);
		expect(isNameAllowed("민지", "ㅅㅂ")).toBe(false);
		expect(isNameAllowed("틀딱")).toBe(false);
	});

	it("AI 문구엔 욕·거친 말을 쓰지 않는다", () => {
		expect(isCopyTextAllowed("ㅅㅂ 대단해요")).toBe(false);
		expect(isCopyTextAllowed("시발 대단해요")).toBe(false);
		expect(isCopyTextAllowed("존나 대단해요")).toBe(false);
		expect(isCopyTextAllowed("ㅈㄴ 대단해요")).toBe(false);
		expect(isCopyTextAllowed("미친 집중력이네요")).toBe(true);
	});

	it("위험한 목표를 잡고, 간헐적 단식 같은 일반 목표는 통과", () => {
		expect(isDangerousGoal("일주일 굶기")).toBe(true);
		expect(isDangerousGoal("간헐적 단식 16시간")).toBe(false);
	});

	it("출력: 빈 문구·60자 초과·서비스 금지어는 탈락, 연속 6일째는 통과", () => {
		expect(isCopyTextAllowed("  ")).toBe(false);
		expect(isCopyTextAllowed("가".repeat(60))).toBe(true);
		expect(isCopyTextAllowed("가".repeat(61))).toBe(false);
		expect(isCopyTextAllowed("환급은 없어요")).toBe(false);
		expect(isCopyTextAllowed("연속 6일째, 대단해요")).toBe(true);
	});

	it("화면이 쓰는 최대 길이는 가장 긴 말투의 상한과 같다", () => {
		expect(MAX_COPY_LENGTH).toBe(Math.max(...Object.values(MAX_LENGTH_BY_TONE)));
	});

	it("자막은 공백 포함 15자 이하", () => {
		expect(isCaptionAllowed("")).toBe(true);
		expect(isCaptionAllowed("가".repeat(15))).toBe(true);
		expect(isCaptionAllowed(`${"가".repeat(7)} ${"가".repeat(7)}`)).toBe(true);
		expect(isCaptionAllowed("가".repeat(16))).toBe(false);
	});

	it("공용 문구와 톤 예시는 모두 출력 검사를 통과한다", () => {
		for (const t of [...FALLBACK_COPIES.praise, ...FALLBACK_COPIES.roast]) expect(isCopyTextAllowed(t), t).toBe(true);
		for (const tone of ["hype", "bro", "meme", "naruto", "chat"] as const) {
			const { praise, roast } = TONE_EXAMPLES[tone];
			// 나루토는 상한보다 길게 쓰게 하고 서버가 자른다
			const max = tone === "naruto" ? Infinity : MAX_LENGTH_BY_TONE[tone];
			for (const { text, chat } of [...praise, ...roast]) {
				expect(isCopyTextAllowed(text, max), text).toBe(true);
				if (chat) for (const line of [chat.top, chat.bottom]) expect(isCaptionAllowed(line), line).toBe(true);
			}
		}
	});
});

describe("OpenAI 응답 읽기", () => {
	it("검사 결과: 양쪽 다 있어야 하고, 오류면 없는 것으로 본다", () => {
		const ok = { flagged: false };
		expect(readModeration({ moderation: { input: ok, output: { flagged: true } } })).toEqual({
			inputBlocked: false,
			outputFlagged: true,
		});
		expect(readModeration({})).toBe("missing");
		expect(readModeration({ moderation: { input: ok } })).toBe("missing");
		expect(readModeration({ moderation: { input: { type: "error" }, output: ok } })).toBe("missing");
	});

	it("입력은 혐오·괴롭힘·폭력·성적·자해 카테고리만 막는다", () => {
		const read = (categories: Record<string, boolean>) =>
			readModeration({ moderation: { input: { flagged: true, categories }, output: { flagged: false } } });
		for (const c of ["hate", "harassment/threatening", "violence", "sexual/minors", "self-harm/intent"]) {
			expect(read({ [c]: true }), c).toMatchObject({ inputBlocked: true });
		}
		expect(read({ illicit: true, hate: false })).toMatchObject({ inputBlocked: false });
		// 카테고리가 없으면 flagged 로 판단
		expect(readModeration({ moderation: { input: { flagged: true }, output: { flagged: false } } })).toMatchObject({
			inputBlocked: true,
		});
	});

	it("출력 글: message 의 output_text 만 읽고 거절은 없음으로 본다", () => {
		const body = {
			output: [
				{ type: "reasoning", content: [] },
				{ type: "message", content: [{ type: "output_text", text: "{}" }] },
			],
		};
		expect(readOutputText(body)).toBe("{}");
		expect(readOutputText({ output: [{ type: "message", content: [{ type: "refusal", refusal: "no" }] }] })).toBe(
			undefined,
		);
		expect(readOutputText(null)).toBe(undefined);
	});
});

describe("resultComment", () => {
	it("3일 이상 참여하고 딱 하루 빠지면 한 해를 마무리하는 말", () => {
		expect(resultComment(9, 10)).toBe("하루 쉬어 갔어도 끝까지 왔네요.\n2026년, 멋지게 마무리했어요.");
		expect(resultComment(2, 3)).toContain("하루 쉬어 갔어도");
		expect(resultComment(8, 10)).not.toContain("하루 쉬어 갔어도");
	});

	it("빠진 날 없음: 짧은 참여와 긴 참여를 나눈다", () => {
		expect(resultComment(10, 10)).toContain("하루도 안 빠졌다고요");
		expect(resultComment(2, 2)).toContain("짧고 굵게");
	});

	it("그 밖에는 0일, 2/3 이상, 2/3 미만으로 나눈다", () => {
		expect(resultComment(0, 10)).toContain("쉬는 게 목표");
		expect(resultComment(0, 1)).toContain("쉬는 게 목표");
		expect(resultComment(8, 10)).toContain("이만큼 해낸 사람");
		expect(resultComment(7, 10)).toContain("이만큼 해낸 사람");
		expect(resultComment(4, 6)).toContain("이만큼 해낸 사람");
		expect(resultComment(6, 10)).toContain("0이 아니라는 게");
		expect(resultComment(1, 2)).toContain("0이 아니라는 게");
		expect(resultComment(3, 5)).toContain("0이 아니라는 게");
	});

	it("두 문장을 한 줄씩, 두 줄로 나눈다", () => {
		for (let joined = 1; joined <= 10; joined++) {
			for (let s = 0; s <= joined; s++) {
				const lines = resultComment(s, joined).split("\n");
				expect(lines).toHaveLength(2);
				for (const line of lines) expect(line.length).toBeLessThanOrEqual(25);
			}
		}
	});

	it("총평도 60자 이하이고 출력 검사를 통과한다", () => {
		for (let joined = 1; joined <= 10; joined++) {
			for (let s = 0; s <= joined; s++) expect(isCopyTextAllowed(resultComment(s, joined))).toBe(true);
		}
	});
});
