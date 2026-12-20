export interface CookieOptions {
	path: string;
	/** 초 단위. 0 이면 지운다. */
	maxAge: number;
	secure: boolean;
}

/**
 * HttpOnly·SameSite=Lax 쿠키.
 * Strict 가 아닌 이유: 카카오·구글에서 콜백으로 돌아오는 이동은 다른 사이트에서 오는 이동이라 Strict 면 state 쿠키가 실리지 않는다.
 * 값은 base64url·숫자·점만 쓰므로 인코딩하지 않는다.
 */
export function serializeCookie(name: string, value: string, options: CookieOptions): string {
	const parts = [`${name}=${value}`, `Path=${options.path}`, `Max-Age=${Math.floor(options.maxAge)}`, "HttpOnly", "SameSite=Lax"];
	if (options.secure) parts.push("Secure");
	return parts.join("; ");
}

/** Cookie 헤더에서 이름이 같은 첫 값 */
export function getCookie(header: string | null, name: string): string | undefined {
	if (!header) return undefined;
	for (const part of header.split(";")) {
		const i = part.indexOf("=");
		if (i < 0) continue;
		if (part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
	}
	return undefined;
}
