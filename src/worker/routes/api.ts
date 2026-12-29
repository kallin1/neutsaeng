import type { AppEnv } from "../env.ts";
import { forbidden, isReadOnlyMethod, isSameOrigin, notFound } from "../http.ts";
import { handleBetsOnMe, handlePlaceBet } from "./bets.ts";
import { handleOpenCard } from "./card-open.ts";
import { handleCards } from "./cards.ts";
import { handleCheck } from "./check.ts";
import { handleClientError } from "./client-error.ts";
import { handleCopy } from "./copy.ts";
import { handleFail } from "./fail.ts";
import { handleGoal } from "./goal.ts";
import { handleFriends } from "./friends.ts";
import { handleCronHealth, handleHealth } from "./health.ts";
import { handleHome } from "./home.ts";
import { handleHomeTiming } from "./home-timing.ts";
import { handleMe, handleUpdateMe } from "./me.ts";
import { handleResult } from "./result.ts";
import { handleReveal } from "./reveals.ts";
import { handleGetShare, handleShareView } from "./share.ts";

/** /api/* */
export async function handleApi(request: Request, _env: AppEnv, url: URL): Promise<Response> {
	// 상태를 바꾸는 요청은 우리 화면에서 온 것만 받는다(CSRF 방어, /auth 와 같은 규칙).
	if (!isReadOnlyMethod(request.method) && !isSameOrigin(request, _env.APP_ORIGIN)) return forbidden();

	// 외부 감시(UptimeRobot)용. 로그인 없이 열린다(routes/health.ts).
	// UptimeRobot 무료는 HEAD 로 확인하므로 HEAD 도 받는다(상태 코드만, 본문 없음).
	const isHealthMethod = request.method === "GET" || request.method === "HEAD";
	if (url.pathname === "/api/health" && isHealthMethod) return headAware(request, await handleHealth(_env));
	if (url.pathname === "/api/health/cron" && isHealthMethod) return headAware(request, await handleCronHealth(_env));

	// 브라우저 오류 보고(로그인 전 화면에서도 나서 세션 없이 받는다). 메시지는 저장하지 않는다.
	if (url.pathname === "/api/client-error" && request.method === "POST") return handleClientError(request, _env);

	// 접속부터 홈이 보일 때까지 걸린 시간(사용자와 연결하지 않아 세션 없이 받는다)
	if (url.pathname === "/api/home-timing" && request.method === "POST") return handleHomeTiming(request, _env);

	// 로그인 상태와 계정 정보(세션 사용자)
	if (url.pathname === "/api/me" && request.method === "GET") return handleMe(request, _env);
	if (url.pathname === "/api/me" && request.method === "PATCH") return handleUpdateMe(request, _env);

	// 홈 데이터(세션 사용자)
	if (url.pathname === "/api/home" && request.method === "GET") return handleHome(request, _env);

	// 받은 카드 목록, 카드를 열었다는 기록(세션 사용자)
	if (url.pathname === "/api/cards" && request.method === "GET") return handleCards(request, _env);
	if (url.pathname === "/api/cards/open" && request.method === "POST") return handleOpenCard(request, _env);

	// 목표 조회·등록·수정(세션 사용자)
	if (url.pathname === "/api/goal" && ["GET", "POST", "PUT"].includes(request.method)) return handleGoal(request, _env);

	// 오늘 체크 저장(세션 사용자)
	if (url.pathname === "/api/check" && request.method === "POST") return handleCheck(request, _env);

	// 오늘은 실패라고 남기기(세션 사용자)
	if (url.pathname === "/api/fail" && request.method === "POST") return handleFail(request, _env);

	// 문구 받기(세션 사용자)
	if (url.pathname === "/api/copy" && request.method === "POST") return handleCopy(request, _env);

	// 시즌 결과(세션 사용자)
	if (url.pathname === "/api/result" && request.method === "GET") return handleResult(request, _env);

	// 공유 링크: 공유 페이지 조회(로그인 없이), 링크를 연 기록(세션 사용자)
	const share = /^\/api\/share\/([^/]+)$/.exec(url.pathname);
	if (share && request.method === "GET") return handleGetShare(_env, share[1]!);
	const shareView = /^\/api\/share\/([^/]+)\/view$/.exec(url.pathname);
	if (shareView && request.method === "POST") return handleShareView(request, _env, shareView[1]!);

	// 베팅: 걸기(세션 사용자), 내 목표에 건 베팅(세션 사용자)
	if (url.pathname === "/api/bets" && request.method === "POST") return handlePlaceBet(request, _env);
	if (url.pathname === "/api/bets/mine" && request.method === "GET") return handleBetsOnMe(request, _env);

	// 친구 목록(세션 사용자), 목표 공개 허용(세션 사용자)
	if (url.pathname === "/api/friends" && request.method === "GET") return handleFriends(request, _env);
	if (url.pathname === "/api/reveals" && request.method === "POST") return handleReveal(request, _env);

	// TODO: health·공유 페이지 조회 외 모든 핸들러는 세션 서명 확인 → 대상 user_id 가 세션 사용자와 같은지 확인 → 처리.
	//       D1 에는 행 단위 권한이 없어 이 검사가 유일한 경계다.
	// 완료: IP·계정별 요청 수 제한, 체크·베팅은 더 엄격하게(rate-limit.ts, index.ts 에서 핸들러보다 먼저).
	//
	// 나
	// 완료: GET /api/me — 표시 이름·제공자·가입일(routes/me.ts)
	// 완료: GET /api/home — 목표, 오늘 체크, 저장된 오늘 칭찬, 기록판, 어제 결과와 카드, 베팅 수, 내 공유 링크 ID(routes/home.ts). AI 는 부르지 않는다.
	// 완료: GET /api/cards — 지금 목표 문구, 받은 카드 목록, 어제 돌려까기가 아직 없으면 그 판정일(routes/cards.ts). AI 는 부르지 않는다.
	// 완료: POST /api/cards/open — 카드를 열었다고 남김(routes/card-open.ts). 다른 브라우저의 홈에서 다시 뜨지 않게 한다.
	// 완료: PATCH  /api/me             이름 변경(routes/me.ts) — 1~10자, 욕 금지
	// 목표
	// 완료: GET /api/goal 내 목표(routes/goal.ts) — 없으면 404.
	// 완료: POST /api/goal 목표 등록(routes/goal.ts) — 등록한 판정일부터 12/31까지, 수정 기한을 함께 저장.
	// 완료: PUT /api/goal 목표 수정(routes/goal.ts) — 수정 기한까지 1번만. 그날 사전 생성 문구는 지운다.
	// 체크·문구
	// 완료: POST   /api/check          오늘 체크 저장(routes/check.ts) — 1인 1일 1회, 중복이면 기존 값 반환. 판정일은 서버 시각으로. 참여 기간 밖이면 거절.
	// 완료: POST   /api/fail           오늘은 실패라고 남김(routes/fail.ts) — 되돌릴 수 없고 그날 체크를 막는다. 판정은 cron 이 한다.
	// 완료: POST   /api/copy           오늘 문구(routes/copy.ts) — 체크와 별도 요청이라 문구가 실패해도 체크는 남는다.
	//                                  저장된 문구가 있으면 그대로 반환(재생성 금지).
	//                                  실패했거나 한 줄 기록 없이 성공했으면 사전 생성 문구. 한 줄 기록을 쓴 성공자나 사전 생성 문구가 없으면 생성(5초, 재시도 없음) → 실패면 사전 생성 문구 → 없으면 공용 문구.
	// 결과
	// 완료: GET    /api/result         시즌 결과(routes/result.ts) — 1/1 04:00 전이나 cron 집계 전에는 '집계 중'. 적중 수는 시즌 성공 여부로 고른다.
	// 친구·베팅
	// 완료: GET    /api/share/:id 에 베팅 수(routes/share.ts), 내 베팅은 POST /api/share/:id/view 응답으로
	// 완료: POST   /api/bets           베팅(routes/bets.ts) — 2/3 이상/미만, 목표 회차당 1인 1회, 결과가 정해지기 전까지 바꿀 수 있음, 결과 확정·참여 1일 확인. 고치기 전 목표에 건 베팅은 '목표 바뀜' 기록으로 남는다.
	// 완료: GET    /api/bets/mine      나한테 건 베팅(routes/bets.ts)
	// 완료: GET    /api/friends        친구 목록(routes/friends.ts) — 내가 목표를 볼 수 있는 사람(링크를 엶, 베팅함, 나에게 공개함)·나에게 베팅한 사람, 100명까지
	// 완료: POST   /api/reveals        목표 공개 허용(routes/reveals.ts) — 내가 목표를 볼 수 있는 사람 중에서 골라 허용, 거두지 않음
	// 응원 기능은 없다(비회원 베팅도 없음).
	// 판정(judgments)을 쓰는 API 는 만들지 않는다 — 판정 확정은 cron 만 한다.
	return notFound();
}

/** HEAD 요청이면 같은 상태·헤더로 본문만 뺀다. */
function headAware(request: Request, res: Response): Response {
	return request.method === "HEAD" ? new Response(null, { status: res.status, headers: res.headers }) : res;
}
