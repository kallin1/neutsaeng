/**
 * 홈 양초 불꽃 단계. 그 사람 참여 기간 중 성공한 날이 많을수록 커진다(화면 표시용, 판정은 서버 cron).
 * 시안은 7일 기준(0, 1~2, 3~4, 5~6, 7)이라 참여 일수에 대한 비율로 옮겼다.
 */
export type FlameLevel = 0 | 1 | 2 | 3 | 4;

export interface FlameView {
	level: FlameLevel;
	/** 단계 그림에 곱할 불꽃 크기. 같은 단계 안에서도 성공할 때마다 커지게 한다 */
	scale: number;
	/** 0~100, 성공한 날 / 참여 일수 */
	percent: number;
	badge: string;
	copy: string;
}

/** 진행 중 문구. 6일 참여면 성공한 날 수와 같아 매일 바뀐다. 다른 참여 일수는 비율로 맞춘다 */
const COPY = [
	"아직 불씨가 없어요. 첫 불꽃을 켜볼까요?",
	"작은 불씨 착화! 온기가 올라와요.",
	"불씨가 자리 잡았어요! 이제 제법 따뜻해요.",
	"기세 좋아요! 불꽃이 점점 거세지는 중.",
	"불 제대로 붙었다! 이제 쉽게 안 꺼져요.",
	"화력 미쳤다! 거의 100% 달성 직전.",
	"올클리어! 촛불이 태양급으로 타오릅니다 🔥",
] as const;

function copyOf(success: number, total: number): string {
	const last = COPY.length - 1;
	if (success === 0) return COPY[0];
	if (success === total) return COPY[last]!;
	// 첫 문구는 0일, 끝 문구는 전부 성공했을 때만
	return COPY[Math.min(last - 1, Math.max(1, Math.round((success / total) * last)))]!;
}

/** 시즌이 끝난 뒤(1/1 04:00부터)의 문구 */
const OVER_COPY: Record<FlameLevel, string> = {
	0: "이번엔 불을 못 켰어요.",
	1: "작아도 불씨는 켰어요.",
	2: "불꽃은 확실히 피웠어요.",
	3: "활활 타오른 연말이었어요.",
	4: "올클리어! 하루도 안 꺼뜨렸어요 🔥",
};

/** 단계별 그림(Candle.tsx)의 불꽃 높이. 0 단계는 연기뿐이라 크기를 바꾸지 않는다 */
const DRAWN_HEIGHT: Record<FlameLevel, number> = { 0: 0, 1: 29, 2: 43, 3: 56, 4: 66 };
const MIN_HEIGHT = 22;

function flameScale(level: FlameLevel, ratio: number): number {
	if (level === 0) return 1;
	return (MIN_HEIGHT + (DRAWN_HEIGHT[4] - MIN_HEIGHT) * ratio) / DRAWN_HEIGHT[level];
}

export function flameOf(successDays: number, joinedDays: number, seasonOver = false): FlameView {
	const total = Math.max(1, joinedDays);
	const success = Math.min(Math.max(0, successDays), total);
	const ratio = success / total;
	const level: FlameLevel = success === 0 ? 0 : success === total ? 4 : ratio <= 2 / 7 ? 1 : ratio <= 4 / 7 ? 2 : 3;
	const percent = Math.round(ratio * 100);
	const badge = percent === 100 ? "100% 올클리어!" : `${percent}% ${seasonOver ? "달성" : "타오르는 중"}`;
	return { level, scale: flameScale(level, ratio), percent, badge, copy: seasonOver ? OVER_COPY[level] : copyOf(success, total) };
}
