import { sameDayText } from "./sameDay.ts";
import type { CopyKind } from "./types.ts";

/**
 * 사전 생성 문구도 없을 때 쓰는 공용 문구 풀(AI 한도 초과, 오류, 검사 탈락).
 * 누구에게나 나가므로 이름·숫자·목표를 넣지 않는다. 60자 이하.
 * 말투는 AI 문구와 같이 주접·헤이 브로·밈을 섞는다.
 */
export const FALLBACK_COPIES: Record<CopyKind, readonly string[]> = {
	praise: [
		"방금 그 체크에 2026년이 기립했어요. 앉으라고 해도 안 앉네요.",
		"달력이 당신 눈치를 보기 시작했어요. 오늘 칸은 자진해서 비켰대요.",
		"목표가 방금 항복 문서에 서명했어요. 조건은 없대요.",
		"세상이 오늘 당신 때문에 조금 바빠졌어요. 전설 등재 서류가 많아서요.",
		"헤이 브로, 방금 네가 누른 건 버튼이 아니야. 역사의 다음 페이지였어.",
		"브로, 오늘의 너를 어제의 네가 봤다면 사인을 부탁했을 거야.",
		"이봐 브로, 작은 체크 하나였지. 하지만 나비는 이미 날갯짓을 시작했어.",
		"오늘 체크한 거 봤냐? 가슴이 웅장해진다.",
		"“체크함” 이 부분 진짜 감동. 어차피 오늘 울려고 했음.",
		"목표 달성이 해졌어. 완전히 야르다.",
	],
	roast: [
		"어제를 새것 그대로 보존하셨네요. 박물관에서 연락 올 거예요.",
		"어제 목표에게 유급 휴가를 주셨다면서요. 복지가 업계 최고예요.",
		"체력을 어제 하루 통째로 저축하셨네요. 오늘 만기예요.",
		"어제 체크 버튼 수명을 하루 늘려 주셨어요. 환경 보호 감사합니다.",
		"헤이 브로, 어제 넌 아무것도 안 했어. 그것도 아주 성실하게.",
		"이봐 브로, 모든 영웅은 한 번 쉬어 가지. 근데 보통 뭘 하고 나서 쉬더라고.",
		"브로, 어제의 너는 오늘의 너를 믿었어. 부담은 네 몫이야.",
		"어제 목표 앞에서 난 이런 선택을 해버려. 취침.",
		"하마터면 어제 열심히 살 뻔했다. 큰일 날 뻔.",
		"어제는 졌지만 잘 쉬었다. 일단 L을 가져가.",
	],
};

/**
 * 공용 문구를 고를 때 쓰는 seed. 사용자·판정일마다 달라서 같은 날 여러 명이 대체돼도 문구가 섞인다.
 * (FNV-1a 32비트. 보안 용도 아님)
 */
export function fallbackSeed(...parts: readonly string[]): number {
	let h = 0x811c9dc5;
	for (const ch of parts.join("|")) {
		h ^= ch.codePointAt(0)!;
		h = Math.imul(h, 0x01000193) >>> 0;
	}
	return h;
}

/** 실패를 그날 바로 남겼을 때의 돌려까기 풀. "어제"를 "오늘"로 바꿀 수 없는 문구는 뺀다 */
const SAME_DAY_ROASTS: readonly string[] = FALLBACK_COPIES.roast.flatMap((t) => sameDayText(t) ?? []);

/** 대체 문구 하나를 고른다. seed 가 같으면 같은 문구. sameDay: 그날 바로 보여주는 돌려까기 */
export function pickFallback(kind: CopyKind, seed = 0, sameDay = false): string {
	const pool = sameDay && kind === "roast" ? SAME_DAY_ROASTS : FALLBACK_COPIES[kind];
	return pool[Math.abs(Math.trunc(seed)) % pool.length]!;
}
