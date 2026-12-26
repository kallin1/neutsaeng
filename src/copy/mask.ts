/** 가린 자리에 남기는 말. 지시문이 언급하지 말라고 알려 준다 */
export const MASKED = "(가림)";

/** 번호로 볼 최소 숫자 수. "10-20-30회" 같은 운동 기록은 남긴다 */
const MIN_NUMBER_DIGITS = 7;

/**
 * 본인 기록에서 전화번호·이메일·주민번호·계좌·카드 번호·비밀번호·동호수를 가린다. AI 로 보내기 전에 쓴다.
 * 모델에게 옮겨 적지 말라고만 하면 그대로 적는 일이 잦고(실측), 보낼 필요도 없는 값이다. 이름·도로명 주소는 지시문이 맡는다.
 */
export function maskPersonalInfo(text: string): string {
	return text
		.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, MASKED)
		.replace(/((?:비번|비밀번호|패스워드|암호)[^\d]{0,4})\d{3,}/g, `$1${MASKED}`)
		.replace(/\d+(?:[-.]\d+)+|\d{2,4}(?: \d{3,4}){2,}|\d+/g, (n) => (n.replace(/\D/g, "").length >= MIN_NUMBER_DIGITS ? MASKED : n))
		.replace(/\d+동\s*\d+호/g, MASKED);
}

/**
 * 다루지 않는 주제가 분명한 말. 기록에 있으면 기록을 통째로 AI 에 보내지 않는다(지시문만으로는 가끔 새어 나온다).
 * 평범한 기록이 걸리지 않게 뜻이 하나뿐인 말만 넣는다. 나머지는 지시문이 맡는다.
 */
const OFF_TOPIC =
	/못생|이혼|별거 중|가정 ?폭력|우울증|공황|당뇨|암 진단|여자라서|남자라서|여자라면|남자라면|여자는|남자는|여자답|남자답|전라도|경상도|충청도|사투리|예수|하나님|하느님|부처님|알라신|대통령|국회의원|여당|야당|보수랑|진보랑|좌파|우파/;

/** AI 에 보낼 한 줄 기록. 없거나 다루지 않는 주제면 null, 아니면 개인정보를 가린 글 */
export function noteForAi(note: string | undefined): string | null {
	if (!note?.trim() || OFF_TOPIC.test(note)) return null;
	return maskPersonalInfo(note);
}
