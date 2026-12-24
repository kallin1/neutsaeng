import { useEffect, useRef } from "react";
import styles from "./ManualCopy.module.css";

/** 공유도 자동 복사도 안 될 때 직접 복사할 주소. 누른 버튼 바로 뒤에 둔다 */
export function ManualCopy({ url }: { url: string }) {
	const boxRef = useRef<HTMLDivElement>(null);

	// 버튼이 화면이나 모달 맨 아래에 있으면 안내가 가려진 곳에 생긴다
	useEffect(() => {
		boxRef.current?.scrollIntoView({ block: "nearest" });
	}, []);

	return (
		<div ref={boxRef} className={styles.box} role="status">
			<p className={styles.label}>이 주소를 복사해 보내 주세요</p>
			<p className={styles.url}>{url}</p>
		</div>
	);
}
