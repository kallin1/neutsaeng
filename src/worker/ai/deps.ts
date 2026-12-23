import type { AiCallObservation } from "../../copy/index.ts";
import { COPY_MODEL } from "../../copy/openai.ts";
import type { AppEnv } from "../env.ts";
import { type AiPurpose, recordAiCall } from "../metrics.ts";

/** AI 문구 작업에 필요한 것. 테스트에서는 가짜 DB·fetch 를 넣는다. */
export interface AiServiceDeps {
	db: D1Database;
	fetch: typeof fetch;
	apiKey: string;
	/** safety_identifier 를 만드는 HMAC 키. 비어 있으면 safety_identifier 를 보내지 않는다. */
	safetyKey: string;
	/** 서비스 하루 AI 호출 상한 */
	aiCap: number;
	/** OpenAI 키가 있어 AI 를 부를 수 있는지 */
	aiEnabled: boolean;
	now: Date;
	/** 기다리기(다른 요청이 문구를 만드는 중일 때). 없으면 setTimeout. 테스트에서 바꾼다. */
	sleep?: (ms: number) => Promise<void>;
	/** AI 를 실제로 부를 때마다(감시·비용 측정). 없으면 재지 않는다. */
	onAiCall?: (purpose: AiPurpose, call: AiCallObservation) => void;
}

/** CopyDeps.onCall 로 넘길 함수. 용도는 부르는 쪽이 정한다. */
export function aiCallObserver(deps: AiServiceDeps, purpose: AiPurpose): { onCall?: (call: AiCallObservation) => void } {
	const observe = deps.onAiCall;
	return observe ? { onCall: (call) => observe(purpose, call) } : {};
}

export function aiDepsFromEnv(env: AppEnv, now: Date): AiServiceDeps {
	const cap = Number(env.AI_DAILY_CAP);
	return {
		db: env.DB,
		fetch: (input, init) => fetch(input, init),
		apiKey: env.OPENAI_API_KEY,
		safetyKey: env.SESSION_SIGNING_KEY ?? "",
		aiCap: Number.isFinite(cap) && cap >= 0 ? cap : 0,
		aiEnabled: Boolean(env.OPENAI_API_KEY),
		now,
		onAiCall: (purpose, call) => recordAiCall(env, purpose, COPY_MODEL, call),
	};
}
