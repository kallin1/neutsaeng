import { Fragment } from "react";
import { useLocation, useNavigate } from "react-router";
import policyMarkdown from "../../../docs/privacy-policy.md?raw";
import { Screen } from "../components/Screen.tsx";
import { TextButton } from "../components/TextButton.tsx";
import { type Inline, parsePolicy } from "../policy.ts";
import styles from "./Privacy.module.css";

const blocks = parsePolicy(policyMarkdown);

function Inlines({ items }: { items: Inline[] }) {
	return items.map((it, i) => {
		if (it.kind === "bold") return <strong key={i}>{it.text}</strong>;
		if (it.kind === "code") return <code key={i}>{it.text}</code>;
		return <Fragment key={i}>{it.text}</Fragment>;
	});
}

/** 개인정보처리방침. 로그인 없이 열린다. 내용은 docs/privacy-policy.md 를 그대로 그린다. */
export function Privacy() {
	const navigate = useNavigate();
	const location = useLocation();
	// 앱 안에서 넘어왔으면 그 화면으로, 링크로 바로 열었으면 첫 화면으로.
	const back = () => (location.key === "default" ? navigate("/") : navigate(-1));

	return (
		<Screen label="개인정보처리방침">
			<TextButton onClick={() => void back()} variant="back">
				← 뒤로
			</TextButton>
			<article className={styles.doc}>
				{blocks.map((b, i) => {
					switch (b.kind) {
						case "h1":
							return (
								<h1 key={i} className={styles.title}>
									{b.text}
								</h1>
							);
						case "h2":
							return <h2 key={i}>{b.text}</h2>;
						case "p":
							return (
								<p key={i}>
									<Inlines items={b.inlines} />
								</p>
							);
						case "list":
							return (
								<ul key={i}>
									{b.items.map((item, j) => (
										<li key={j}>
											<Inlines items={item} />
										</li>
									))}
								</ul>
							);
						case "table":
							return (
								<div key={i} className={styles.tableWrap}>
									<table>
										<thead>
											<tr>
												{b.head.map((c, j) => (
													<th key={j} scope="col">
														<Inlines items={c} />
													</th>
												))}
											</tr>
										</thead>
										<tbody>
											{b.rows.map((row, j) => (
												<tr key={j}>
													{row.map((c, k) => (
														<td key={k}>
															<Inlines items={c} />
														</td>
													))}
												</tr>
											))}
										</tbody>
									</table>
								</div>
							);
					}
				})}
			</article>
		</Screen>
	);
}
