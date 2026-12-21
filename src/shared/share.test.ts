import { describe, expect, it } from "vitest";
import { isShareId } from "./share.ts";

describe("isShareId", () => {
	it("base64url 22자만 받는다", () => {
		expect(isShareId("AbCdEfGhIjKlMnOpQr_-09")).toBe(true);
		expect(isShareId("AbCdEfGhIjKlMnOpQr_-0")).toBe(false);
		expect(isShareId("AbCdEfGhIjKlMnOpQr_-090")).toBe(false);
		expect(isShareId("AbCdEfGhIjKlMnOpQr+/09")).toBe(false);
		expect(isShareId("AbCdEfGhIjKlMnOpQr.-09")).toBe(false);
		expect(isShareId("")).toBe(false);
	});
});
