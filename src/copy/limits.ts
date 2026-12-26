import type { CopyTone } from "./types.ts";

/** 말투별 문구 최대 길이. 헤이 브로는 대서사로 부풀리고 나루토는 장문 감상문이라 더 길다. */
export const MAX_LENGTH_BY_TONE: Record<CopyTone, number> = { hype: 60, bro: 80, meme: 60, naruto: 80, chat: 40 };

/** 말투가 없는 문구(공용 문구, 결과 총평)의 최대 길이 */
export const DEFAULT_MAX_COPY_LENGTH = 60;

/** 어떤 말투든 넘지 않는 길이. 화면이 카드 높이를 잡을 때 쓴다. */
export const MAX_COPY_LENGTH = 80;
