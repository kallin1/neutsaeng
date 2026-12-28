/**
 * 공유 카드 PNG. 화면의 카드(너비 360)를 3배로 찍어 너비 1080, 높이는 카드 내용에 맞춘 이미지를 만든다(DOM 캡처, modern-screenshot).
 * 라이브러리는 공유 화면에서만 받는다(첫 화면 번들에 넣지 않으려고).
 */

const SCALE = 3;

/** Safari 는 SVG 안 웹폰트를 첫 그리기에 빠뜨리곤 해서 라이브러리의 다시 그리기를 더 돌린다 */
const EXTRA_REDRAWS = 2;
const REDRAW_INTERVAL_MS = 100;

/** 웹뷰가 프레임을 만들지 않으면 decode() 가 끝나지 않을 수 있다. 그리기는 decode 없이도 온전해서 오래 기다리지 않는다 */
const DECODE_LIMIT_MS = 500;

const loadLibrary = () => import("modern-screenshot");

/** 카드 내용을 받는 동안 라이브러리를 미리 받는다 */
export function preloadCapture(): void {
	void loadLibrary().catch(() => undefined);
}

export async function captureCard(node: HTMLElement): Promise<Blob> {
	const [lib, sheets] = await Promise.all([loadLibrary(), fontSheets(), fontsReady(node)]);
	const fontCss = await loadedFontCss(sheets);
	const context = await lib.createContext(node, {
		scale: SCALE,
		type: "image/png",
		backgroundColor: getComputedStyle(node).backgroundColor,
		font: { cssText: fontCss },
		onCloneNode: (cloned) => releaseAutoSizes(node, cloned as HTMLElement),
	});
	try {
		const svg = await lib.domToForeignObjectSvg(context);
		return await svgToPng(svg, context.width, context.height, context.drawImageCount + EXTRA_REDRAWS);
	} finally {
		lib.destroyContext(context);
	}
}

/**
 * 라이브러리가 복제본에 크기를 px 로 박아서, SVG 안 글자가 화면보다 조금만 넓어도 줄이 꺾여 상자 밖으로 나간다.
 * 원본에서 정하지 않은 크기는 지워 내용에 맞춰 다시 정해지게 한다
 */
function releaseAutoSizes(node: HTMLElement, cloned: HTMLElement): void {
	// Firefox, iOS 16.3 이하에는 없다
	if (typeof node.computedStyleMap !== "function") return;
	const originals = [...node.querySelectorAll("*")];
	const clones = [...cloned.querySelectorAll("*")];
	if (!sameTags(originals, clones)) return;
	originals.forEach((original, i) => {
		const clone = clones[i];
		if (!(original instanceof HTMLElement) || !(clone instanceof HTMLElement)) return;
		const computed = original.computedStyleMap();
		for (const name of autoSizeProps((prop) => computed.get(prop)?.toString())) clone.style.removeProperty(name);
	});
}

/** 짝이 어긋난 채로 지우면 엉뚱한 요소의 크기가 풀린다 */
export function sameTags(a: readonly { tagName: string }[], b: readonly { tagName: string }[]): boolean {
	return a.length === b.length && a.every((el, i) => el.tagName === b[i]?.tagName);
}

/** 정하지 않은 값(auto, none)이라도 getComputedStyle 이 px 로 돌려주는 속성과, 함께 박히는 이름 */
const AUTO_SIZES = [
	{ prop: "width", unset: "auto", baked: ["width", "inline-size"] },
	{ prop: "height", unset: "auto", baked: ["height", "block-size"] },
	{ prop: "grid-template-columns", unset: "none", baked: ["grid-template-columns"] },
	{ prop: "grid-template-rows", unset: "none", baked: ["grid-template-rows"] },
] as const;

export function autoSizeProps(computed: (prop: string) => string | undefined): string[] {
	return AUTO_SIZES.flatMap(({ prop, unset, baked }) => (computed(prop) === unset ? baked : []));
}

/** 글꼴을 받은 뒤 ready 는 다음 배치 때 풀리는데, 프레임을 만들지 않는 웹뷰에서는 늦어질 수 있어 직접 시킨다 */
async function fontsReady(node: HTMLElement): Promise<void> {
	const timer = window.setInterval(() => node.getBoundingClientRect(), 100);
	try {
		await document.fonts.ready;
	} finally {
		window.clearInterval(timer);
	}
}

/** 라이브러리의 domToBlob 은 decode() 를 30초, toBlob() 을 끝없이 기다려서 그리기는 직접 한다 */
async function svgToPng(svg: SVGElement, width: number, height: number, redraws: number): Promise<Blob> {
	const image = await loadImage(svgDataUrl(svg));
	await Promise.race([image.decode().catch(() => undefined), sleep(DECODE_LIMIT_MS)]);
	const canvas = document.createElement("canvas");
	canvas.width = Math.floor(width * SCALE);
	canvas.height = Math.floor(height * SCALE);
	const context = canvas.getContext("2d");
	if (!context) throw new Error("canvas 2d");
	context.drawImage(image, 0, 0, canvas.width, canvas.height);
	for (let i = 0; i < redraws; i++) {
		await sleep(REDRAW_INTERVAL_MS);
		context.clearRect(0, 0, canvas.width, canvas.height);
		context.drawImage(image, 0, 0, canvas.width, canvas.height);
	}
	return dataUrlToBlob(canvas.toDataURL("image/png"));
}

function loadImage(src: string): Promise<HTMLImageElement> {
	return new Promise((resolve, reject) => {
		const image = new Image();
		image.decoding = "sync";
		image.onload = () => resolve(image);
		image.onerror = () => reject(new Error("card svg"));
		image.src = src;
	});
}

/** blob URL 로 넣으면 캔버스를 읽을 수 없게 되는 브라우저가 있어 data URL 로 넣는다 */
function svgDataUrl(svg: SVGElement): string {
	return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xmlSafe(new XMLSerializer().serializeToString(svg)))}`;
}

/** 사용자가 쓴 글에 XML 에 못 넣는 글자(제어 문자, 짝 없는 서로게이트)가 있으면 이미지가 열리지 않는다 */
export function xmlSafe(xml: string): string {
	return xml.replace(/[\u0000-\u0008\v\f\u000E-\u001F\uD800-\uDFFF\uFFFE\uFFFF]/gu, "");
}

export function dataUrlToBlob(dataUrl: string): Blob {
	const [head = "", body = ""] = dataUrl.split(",");
	const type = /^data:([^;]+)/.exec(head)?.[1] ?? "";
	return new Blob([Uint8Array.from(atob(body), (c) => c.charCodeAt(0))], { type });
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function fontSheets(): Promise<string> {
	const links = document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href^="/fonts/"]');
	const sheets = await Promise.all([...links].map(async (link) => absoluteUrls(await (await fetch(link.href)).text(), link.href)));
	return sheets.join("\n");
}

/**
 * 화면에 실제로 쓰인 글꼴 조각만 data URL 로 넣은 @font-face.
 * 한글 글꼴은 조각이 92개(약 3MB)라 다 넣을 수 없다
 */
async function loadedFontCss(css: string): Promise<string> {
	const loaded: LoadedFace[] = [];
	document.fonts.forEach((f) => {
		if (f.status === "loaded") loaded.push(f);
	});
	const blocks = await Promise.all(pickFontFaces(css, loaded).map((block) => inlineUrls(block)));
	return blocks.join("\n");
}

/** 글꼴 스타일시트는 url() 이 상대 경로라 스타일시트 주소 기준으로 바꾼다 */
export function absoluteUrls(css: string, base: string): string {
	return css.replace(/url\((['"]?)([^)'"]+)\1\)/g, (_, q: string, url: string) => `url(${q}${new URL(url, base).href}${q})`);
}

/** 로컬은 http 라 둘 다 받는다 */
export async function inlineUrls(block: string, toDataUrl: (url: string) => Promise<string> = dataUrlOf): Promise<string> {
	const urls = [...new Set(block.match(/https?:\/\/[^)'"\s]+/g) ?? [])];
	const dataUrls = await Promise.all(urls.map(toDataUrl));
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
