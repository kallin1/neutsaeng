// 공유 링크 미리보기(OG) 메타. 메신저가 링크를 펼칠 때 보이는 제목과 설명.
// HTMLRewriter 에 html 로 넣으므로 사용자 입력(이름·목표)은 여기서 반드시 이스케이프한다.

import { BET_SIDE, betLabel } from "../shared/bet.ts";

export interface ShareMeta {
	title: string;
	description: string;
}

/** 사람과 목표가 보이는 제목. 예: "민지의 늦생: 하루 30분 운동" */
export function shareMetaOf(input: { displayName: string; goal: string; joinedDays: number }): ShareMeta {
	return {
		title: `${input.displayName}의 늦생: ${input.goal}`,
		description: `${input.displayName}, ${input.joinedDays}일 동안 얼마나 해낼까? ${betLabel("success")}과 ${BET_SIDE.fail} 중 하나에 걸어 보세요.`,
	};
}

/** <head> 에 넣을 og:title·og:description 태그 */
export function shareMetaTags(meta: ShareMeta): string {
	return [
		`<meta property="og:title" content="${escapeHtml(meta.title)}" />`,
		`<meta property="og:description" content="${escapeHtml(meta.description)}" />`,
	].join("");
}

export function escapeHtml(value: string): string {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");
}
