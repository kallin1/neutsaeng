/**
 * 요청 수 제한 기준. cloudflare.config.ts 의 RL_* 바인딩과 rate-limit.ts 의 메모리 카운터가 같이 읽는다.
 * period 는 Cloudflare 바인딩 제약으로 10 또는 60(초)만 된다.
 */
export const RATE_LIMITS = {
	/** IP: /api·/auth·/s. 통신사 NAT 로 여러 사람이 한 IP 를 쓰므로 넉넉하게. */
	ip: { limit: 300, period: 60 },
	/** 계정: 로그인한 사람의 /api */
	user: { limit: 120, period: 60 },
	/** 엄격: 체크·베팅(계정당) */
	strict: { limit: 10, period: 60 },
} as const;
