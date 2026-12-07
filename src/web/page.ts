import { formatSourceRef } from "../format";
import { escapeHtml } from "../text";
import { formatKst } from "../time";
import type { DigestItem, DigestView, SourceRef } from "../types";
import baseCss from "./base.css";

export interface PageModel {
	digest: DigestView | null;
	recent: { id: number; slot: number }[];
	status: { total: number; ok: number };
}

const FONT_URL =
	"https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css";

// base.css 로 안 되는 것: 요약과 소스 줄을 제목 줄과 같은 안쪽 여백에 맞추고,
// 지난 회차 링크를 한 줄에 이어 놓는다.
const PAGE_CSS =
	".record>header{padding-bottom:6px}.record>p{margin:0;padding:0 18px 6px}.record>.facts{padding:0 18px 14px}.recent{display:flex;flex-wrap:wrap;gap:6px 20px}";

function isWebUrl(url: string): boolean {
	try {
		const { protocol } = new URL(url);
		return protocol === "http:" || protocol === "https:";
	} catch {
		return false;
	}
}

function link(url: string, text: string): string {
	const label = escapeHtml(text);
	return isWebUrl(url)
		? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`
		: label;
}

function sourceFact(ref: SourceRef): string {
	return `<span>${link(ref.url, formatSourceRef(ref))}</span>`;
}

function renderItem(item: DigestItem): string {
	const summary =
		item.summary === null ? "" : `\n<p>${escapeHtml(item.summary)}</p>`;
	const facts =
		item.sources.length === 0
			? ""
			: `\n<div class="facts">${item.sources.map(sourceFact).join("")}</div>`;
	return `<article class="record" id="item-${item.rank}">
<header><span class="id">${item.rank}</span><span class="title">${link(item.url, item.title)}</span></header>${summary}${facts}
</article>`;
}

function renderBody(digest: DigestView | null): string {
	if (digest === null) return '<p class="lead">아직 회차가 없습니다.</p>';
	if (digest.items.length === 0) {
		return '<p class="lead">이번 회차에는 새 소식이 없습니다.</p>';
	}
	const items = [...digest.items].sort((a, b) => a.rank - b.rank);
	return `<div class="records">\n${items.map(renderItem).join("\n")}\n</div>`;
}

function renderRecent(recent: PageModel["recent"]): string {
	if (recent.length === 0) return "";
	const links = recent
		.map(
			(r) =>
				`<li><a href="/d/${r.id}">${escapeHtml(formatKst(r.slot))}</a></li>`,
		)
		.join("");
	return `<section>
<h2>지난 회차</h2>
<ul class="plain recent">${links}</ul>
</section>`;
}

export function renderPage(model: PageModel): string {
	const { digest, recent, status } = model;
	const when =
		digest === null
			? ""
			: `<div class="meta"><span>${escapeHtml(formatKst(digest.slot))} 회차</span></div>`;
	return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>it-pulse</title>
<link rel="stylesheet" href="${FONT_URL}" />
<style>${baseCss}</style>
<style>${PAGE_CSS}</style>
</head>
<body>
<main class="page">
<header class="page-head">
<h1>it-pulse</h1>
${when}
</header>
${renderBody(digest)}
${renderRecent(recent)}
<p class="small muted">소스 ${status.total}개 중 ${status.ok}개 수집 성공</p>
</main>
</body>
</html>
`;
}
