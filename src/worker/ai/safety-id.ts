// OpenAI safety_identifier: 사용자 ID 를 그대로 보내지 않고 HMAC 으로 가린다.
// 제공자 사용자 ID(카카오 회원번호 등)는 추측 가능해서 단순 해시로는 되돌릴 수 있기 때문이다.

const encoder = new TextEncoder();
/** 같은 키를 세션 서명에도 쓰므로 용도를 구분하는 접두어를 붙인다. */
const PURPOSE = "openai-safety-id:";
/** 16바이트(hex 32자)면 사용자 구분에 충분하다. */
const ID_HEX_LENGTH = 32;

/** 키가 없으면 undefined(safety_identifier 를 보내지 않는다). */
export async function safetyIdentifierOf(key: string, userId: string): Promise<string | undefined> {
	if (!key) return undefined;
	const cryptoKey = await crypto.subtle.importKey("raw", encoder.encode(key), { name: "HMAC", hash: "SHA-256" }, false, [
		"sign",
	]);
	const sig = await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(PURPOSE + userId));
	return [...new Uint8Array(sig)]
		.map((b) => b.toString(16).padStart(2, "0"))
		.join("")
		.slice(0, ID_HEX_LENGTH);
}
