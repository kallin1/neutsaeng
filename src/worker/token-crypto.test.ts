import { describe, expect, it } from "vitest";
import { decryptToken, encryptToken } from "./token-crypto.ts";

describe("제공자 토큰 암호화", () => {
	it("같은 키·위치로 풀린다", async () => {
		const stored = await encryptToken("key-1", "refresh-token", "google:sub-1");
		expect(stored).not.toContain("refresh-token");
		expect(await decryptToken("key-1", stored, "google:sub-1")).toBe("refresh-token");
	});

	it("같은 토큰도 매번 다르게 암호화된다", async () => {
		const a = await encryptToken("key-1", "refresh-token", "google:sub-1");
		const b = await encryptToken("key-1", "refresh-token", "google:sub-1");
		expect(a).not.toBe(b);
	});

	it("키가 다르거나 다른 행으로 옮기거나 형식이 틀리면 null", async () => {
		const stored = await encryptToken("key-1", "refresh-token", "google:sub-1");
		expect(await decryptToken("key-2", stored, "google:sub-1")).toBeNull();
		expect(await decryptToken("key-1", stored, "google:sub-2")).toBeNull();
		expect(await decryptToken("key-1", "broken", "google:sub-1")).toBeNull();
		expect(await decryptToken("key-1", `${stored}.x`, "google:sub-1")).toBeNull();
	});

	it("키가 비어 있으면 암호화하지 않는다", async () => {
		await expect(encryptToken("", "refresh-token", "google:sub-1")).rejects.toThrow("PROVIDER_TOKEN_KEY");
	});
});
