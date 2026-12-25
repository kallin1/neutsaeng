import { useEffect, useRef, useState, type RefObject } from "react";
import { captureCard } from "../cardImage.ts";
import { kakaoExternalUrl } from "../login.ts";
import { isKakaoTalk, needsExternalBrowser, shareImage } from "../shareApi.ts";
import { PrimaryButton } from "./PrimaryButton.tsx";
import styles from "./ShareImageActions.module.css";

type Image = { kind: "making" } | { kind: "ready"; file: File; url: string } | { kind: "error" };

type Props = {
	/** 찍을 카드. 카드를 그린 뒤에 이 컴포넌트를 그린다 */
	target: RefObject<HTMLElement | null>;
	fileName: string;
	/** 길게 눌러 저장할 때 보이는 이미지의 대체 텍스트 */
	alt: string;
};

/** 카드 이미지 공유 버튼. 화면에 들어오면 PNG 를 미리 만든다(iOS 는 누른 뒤 기다리면 공유를 막는다) */
export function ShareImageActions({ target, fileName, alt }: Props) {
	const [image, setImage] = useState<Image>({ kind: "making" });
	const [notice, setNotice] = useState<"preview" | "download" | null>(null);
	const [external, setExternal] = useState(() => needsExternalBrowser());
	const previewRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const node = target.current;
		if (!node || external) return;
		let alive = true;
		let url: string | null = null;
		captureCard(node).then(
			(blob) => {
				if (!alive) return;
				url = URL.createObjectURL(blob);
				setImage({ kind: "ready", file: new File([blob], fileName, { type: "image/png" }), url });
			},
			() => {
				if (alive) setImage({ kind: "error" });
			},
		);
		return () => {
			alive = false;
			if (url) URL.revokeObjectURL(url);
		};
	}, [target, fileName, external]);

	useEffect(() => {
		if (notice === "preview") previewRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
	}, [notice]);

	function share() {
		if (image.kind !== "ready") return;
		void shareImage(image.file).then((outcome) => {
			if (outcome === "download") download(image.url, fileName);
			if (outcome === "preview" && isKakaoTalk()) return setExternal(true);
			if (outcome === "preview" || outcome === "download") setNotice(outcome);
		});
	}

	if (external) {
		return (
			<div className={styles.actions}>
				<PrimaryButton key="external" onClick={openOutside}>
					브라우저에서 열어 공유하기
				</PrimaryButton>
				<p className={styles.notice} role="status">
					카카오톡에서는 이미지를 바로 공유할 수 없어요. 열린 브라우저에서 로그인이 필요할 수 있어요.
				</p>
			</div>
		);
	}

	return (
		<div className={styles.actions}>
			{image.kind === "error" ? (
				<p className={styles.notice} role="alert">
					이미지를 만들지 못했어요. 새로고침해 주세요.
				</p>
			) : (
				// 속성만 바꾸면 다시 그려지지 않는 웹뷰가 있을 수 있어, 준비되면 새 버튼으로 바꾼다
				<PrimaryButton key={image.kind} onClick={share} disabled={image.kind !== "ready"}>
					{image.kind === "ready" ? "이미지로 공유하기" : "이미지 만드는 중…"}
				</PrimaryButton>
			)}
			{notice === "download" && (
				<p className={styles.notice} role="status">
					이미지를 내려받았어요.
				</p>
			)}
			{notice === "preview" && image.kind === "ready" && (
				<div ref={previewRef} className={styles.preview}>
					<p className={styles.notice} role="status">
						이미지를 길게 눌러 저장하세요.
					</p>
					<img className={styles.image} src={image.url} alt={alt} />
				</div>
			)}
		</div>
	);
}

function openOutside() {
	const { origin, pathname, search } = window.location;
	window.location.assign(kakaoExternalUrl(`${origin}${pathname}${search}`));
}

function download(url: string, fileName: string) {
	const a = document.createElement("a");
	a.href = url;
	a.download = fileName;
	a.click();
}
