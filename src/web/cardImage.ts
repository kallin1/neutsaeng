/**
 * 공유 카드 PNG. 화면의 카드(너비 360)를 3배로 찍어 너비 1080, 높이는 카드 내용에 맞춘 이미지를 만든다(DOM 캡처, modern-screenshot).
 * 라이브러리는 공유 화면에서만 받는다(첫 화면 번들에 넣지 않으려고).
 */

const SCALE = 3;

/** Safari 는 SVG 안 웹폰트를 첫 그리기에 빠뜨리곤 해서 라이브러리의 다시 그리기를 더 돌린다 */
const EXTRA_REDRAWS = 2;

export async function captureCard(node: HTMLElement): Promise<Blob> {
	await document.fonts.ready;
	const [lib, fontCss] = await Promise.all([import("modern-screenshot"), loadedFontCss()]);
	const context = await lib.createContext(node, {
		scale: SCALE,
		type: "image/png",
		backgroundColor: getComputedStyle(node).backgroundColor,
		font: { cssText: fontCss },
	});
	context.drawImageCount += EXTRA_REDRAWS;
	try {
		return await lib.domToBlob(context);
	} finally {
		lib.destroyContext(context);
	}
}

/**
 * 화면에 실제로 쓰인 글꼴 조각만 data URL 로 넣은 @font-face.
 * 글꼴 스타일시트(Google Fonts, jsDelivr)는 다른 출처라 라이브러리가 읽지 못하고, 한글 글꼴은 조각이 수백 개라 다 넣을 수도 없다
 */
async function loadedFontCss(): Promise<string> {
	const links = document.querySelectorAll<HTMLLinkElement>(
		'link[rel="stylesheet"][href^="https://fonts.googleapis.com/"], link[rel="stylesheet"][href^="https://cdn.jsdelivr.net/"]',
	);
	if (links.length === 0) return "";
	const sheets = await Promise.all([...links].map(async (link) => absoluteUrls(await (await fetch(link.href)).text(), link.href)));
	const css = sheets.join("\n");
	const loaded: LoadedFace[] = [];
	document.fonts.forEach((f) => {
		if (f.status === "loaded") loaded.push(f);
	});
	const blocks = await Promise.all(pickFontFaces(css, loaded).map(inlineUrls));
	return blocks.join("\n");
}

/** jsDelivr 글꼴 스타일시트는 url() 이 상대 경로라 스타일시트 주소 기준으로 바꾼다 */
export function absoluteUrls(css: string, base: string): string {
	return css.replace(/url\((['"]?)([^)'"]+)\1\)/g, (_, q: string, url: string) => `url(${q}${new URL(url, base).href}${q})`);
}

async function inlineUrls(block: string): Promise<string> {
	const urls = [...new Set(block.match(/https:\/\/[^)'"\s]+/g) ?? [])];
	const dataUrls = await Promise.all(urls.map(dataUrlOf));
	return urls.reduce((out, url, i) => out.replaceAll(url, dataUrls[i]!), block);
}

async function dataUrlOf(url: string): Promise<string> {
	const blob = await (await fetch(url)).blob();
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(reader.result as string);
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(blob);
	});
}

export interface LoadedFace {
	family: string;
	weight: string;
	style: string;
	unicodeRange: string;
}

/** 스타일시트의 @font-face 중 브라우저가 불러온 글꼴(글꼴 이름, 굵기, 모양, 글자 범위가 같은 것)만 고른다 */
export function pickFontFaces(css: string, loaded: readonly LoadedFace[]): string[] {
	const keys = new Set(loaded.map(faceKey));
	return (css.match(/@font-face\s*{[^}]*}/g) ?? []).filter((block) =>
		keys.has(
			faceKey({
				family: propOf(block, "font-family") ?? "",
				weight: propOf(block, "font-weight") ?? "normal",
				style: propOf(block, "font-style") ?? "normal",
				unicodeRange: propOf(block, "unicode-range") ?? "U+0-10FFFF",
			}),
		),
	);
}

function propOf(block: string, name: string): string | undefined {
	return new RegExp(`(?:^|[\\s;{])${name}\\s*:\\s*([^;}]+)`).exec(block)?.[1]?.trim();
}

const WEIGHT_NAMES: Record<string, string> = { normal: "400", bold: "700" };

/** 브라우저마다 적는 꼴(따옴표, 대소문자, 0 채움)이 달라 값으로 맞춘다 */
function faceKey(f: LoadedFace): string {
	const family = f.family.replace(/["']/g, "").trim().toLowerCase();
	const weight = WEIGHT_NAMES[f.weight] ?? f.weight;
	const ranges = f.unicodeRange
		.split(",")
		.map((r) => r.trim().replace(/^u\+/i, "").split("-").map((h) => parseInt(h, 16)).join("-"))
		.join(",");
	return `${family}|${weight}|${f.style}|${ranges}`;
}
