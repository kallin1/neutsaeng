/**
 * 제공자 토큰 암호화(AES-GCM). DB 가 새어도 토큰을 쓸 수 없게 한다.
 * 키는 PROVIDER_TOKEN_KEY 에서 HKDF 로 만들고, 저장 위치(제공자·회원번호)를 추가 인증 데이터로 묶어 다른 행으로 옮기면 풀리지 않게 한다.
 * 저장 형식: base64url(iv).base64url(암호문)
 */

import { fromBase64Url, toBase64Url } from "./session.ts";

const IV_BYTES = 12;

export async function encryptToken(secret: string, token: string, context: string): Promise<string> {
	const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
	const sealed = await crypto.subtle.encrypt(
		{ name: "AES-GCM", iv, additionalData: utf8(context) },
		await aesKey(secret),
		utf8(token),
	);
	return `${toBase64Url(iv)}.${toBase64Url(new Uint8Array(sealed))}`;
}

/** 형식이 틀렸거나 키·위치가 다르면 null */
export async function decryptToken(secret: string, stored: string, context: string): Promise<string | null> {
	const [ivPart, sealedPart, ...rest] = stored.split(".");
	const iv = ivPart === undefined ? null : fromBase64Url(ivPart);
	const sealed = sealedPart === undefined ? null : fromBase64Url(sealedPart);
	if (!iv || iv.length !== IV_BYTES || !sealed || rest.length > 0) return null;
	try {
		const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: utf8(context) }, await aesKey(secret), sealed);
		return new TextDecoder().decode(plain);
	} catch {
		return null;
	}
}

let cachedKey: { secret: string; key: Promise<CryptoKey> } | undefined;

function aesKey(secret: string): Promise<CryptoKey> {
	if (!secret) throw new Error("PROVIDER_TOKEN_KEY is not set");
	if (cachedKey?.secret !== secret) {
		const key = crypto.subtle
			.importKey("raw", utf8(secret), "HKDF", false, ["deriveKey"])
			.then((base) =>
				crypto.subtle.deriveKey(
					{ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(), info: utf8("neutsaeng provider token") },
					base,
					{ name: "AES-GCM", length: 256 },
					false,
					["encrypt", "decrypt"],
				),
			);
		cachedKey = { secret, key };
	}
	return cachedKey.key;
}

function utf8(s: string): Uint8Array<ArrayBuffer> {
	return new TextEncoder().encode(s);
}
