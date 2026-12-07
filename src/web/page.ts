import { CONFIG } from "../config";
import { formatSourceRef } from "../format";
import { escapeHtml } from "../text";
import { formatKst, slotTimesKst } from "../time";
import type { DigestItem, DigestView, SourceRef } from "../types";
import baseCss from "./base.css";

/** 슬랙 등록·해지 폼을 보낸 뒤 돌아왔을 때 보여 줄 결과. */
export type SlackNotice =
	| "added"
	| "exists"
	| "full"
	| "invalid"
	| "failed"
	| "removed"
	| "notfound";

export interface PageModel {
	digest: DigestView | null;
	recent: { id: number; slot: number }[];
	status: { total: number; ok: number };
	slack: { count: number; max: number; notice: SlackNotice | null };
}

const NOTICES: Record<
	SlackNotice,
	{ tone: "ok" | "warn" | "info"; text: string }
> = {
	added: {
		tone: "ok",
		text: "등록했습니다. 채널에 확인 메시지를 보냈습니다.",
	},
	exists: { tone: "info", text: "이미 등록된 주소입니다." },
	full: {
		tone: "warn",
		text: "등록할 수 있는 자리가 다 찼습니다. 다른 채널이 해지하면 다시 등록할 수 있습니다.",
	},
	invalid: {
		tone: "warn",
		text: "슬랙 웹훅 주소가 아닙니다. https://hooks.slack.com/services/ 로 시작하는 주소를 넣어 주세요.",
	},
	failed: {
		tone: "warn",
		text: "슬랙이 이 주소로 보낸 확인 메시지를 받지 않아 등록하지 않았습니다. 주소를 다시 확인해 주세요.",
	},
	removed: {
		tone: "ok",
		text: "해지했습니다. 다음 회차부터 보내지 않습니다.",
	},
	notfound: { tone: "info", text: "등록되지 않은 주소입니다." },
};

export function parseSlackNotice(value: string | null): SlackNotice | null {
	return value !== null && Object.hasOwn(NOTICES, value)
		? (value as SlackNotice)
		: null;
}

const FONT_URL =
	"https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css";

// base.css 로 안 되는 것: 요약과 소스 줄을 제목 줄과 같은 안쪽 여백에 맞추고,
// 지난 회차 링크를 한 줄에 이어 놓는다. 제목 옆 아이콘, 웹훅 입력 칸 폭, 꺼진 버튼.
const PAGE_CSS =
	".record>header{padding-bottom:6px}.record>p{margin:0;padding:0 18px 6px}.record>.facts{padding:0 18px 14px}.recent{display:flex;flex-wrap:wrap;gap:6px 20px}.brand{display:flex;align-items:center;gap:12px}.brand>img{flex:none;border-radius:9px}.bar>.input{flex:1 1 22em;min-width:0}.btn:disabled{opacity:.5;cursor:not-allowed}";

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

function renderSlack(slack: PageModel["slack"]): string {
	const { count, max, notice } = slack;
	const full = count >= max;
	const shown = notice === null ? null : NOTICES[notice];
	const callout =
		shown === null
			? ""
			: `\n<div class="callout ${shown.tone}" role="status">${escapeHtml(shown.text)}</div>`;
	const fullNote = full
		? " 지금은 자리가 다 찼습니다. 다른 채널이 해지하면 다시 등록할 수 있습니다."
		: "";
	return `<section id="slack">
<h2>슬랙 채널로 받기</h2>
<p>하루 두 번(${slotTimesKst().join(", ")} KST) 뽑힌 소식 ${CONFIG.topN}개를 슬랙 채널로 보냅니다. 채널은 ${max}곳까지 등록할 수 있고, 지금 <strong>${count}/${max}</strong>곳이 등록되어 있습니다.${fullNote}</p>${callout}
<ol>
<li><a href="https://api.slack.com/apps" target="_blank" rel="noopener noreferrer">api.slack.com/apps</a>에서 <strong>Create New App</strong> → <strong>From scratch</strong>로 앱을 만들고, 받을 워크스페이스를 고릅니다.</li>
<li>앱 아이콘을 넣으려면 <strong>Basic Information</strong> → <strong>Display Information</strong>에서 <a href="/icon.png" download="it-pulse-icon.png">it-pulse 아이콘</a>을 올립니다. 넣지 않아도 됩니다.</li>
<li>왼쪽 메뉴의 <strong>Incoming Webhooks</strong>를 켜고 <strong>Add New Webhook</strong>을 눌러 받을 채널을 고릅니다. 회사 워크스페이스는 관리자 승인이 필요할 수 있습니다.</li>
<li>나온 <code>https://hooks.slack.com/services/…</code> 주소를 아래에 붙여 넣고 <strong>등록</strong>을 누릅니다. 등록되면 채널에 확인 메시지가 옵니다.</li>
</ol>
<form class="bar" method="post" action="/slack">
<input class="input" type="url" name="webhook" required autocomplete="off" spellcheck="false" placeholder="https://hooks.slack.com/services/…" aria-label="슬랙 웹훅 주소" />
<button class="btn" type="submit" name="action" value="subscribe"${full ? " disabled" : ""}>등록</button>
<button class="btn" type="submit" name="action" value="unsubscribe">해지</button>
</form>
<p class="small muted">웹훅 주소는 발송에만 쓰고 페이지에 보여 주지 않습니다. 해지하려면 등록한 주소를 넣고 해지를 누릅니다. 슬랙에서 웹훅이나 앱을 지우면 다음 발송 때 목록에서 빠집니다.</p>
</section>`;
}

export function renderPage(model: PageModel): string {
	const { digest, recent, status, slack } = model;
	const when =
		digest === null
			? ""
			: `<span>${escapeHtml(formatKst(digest.slot))} 회차</span>`;
	return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>it-pulse</title>
<link rel="icon" type="image/png" href="/icon-128.png" />
<link rel="apple-touch-icon" href="/icon-128.png" />
<link rel="stylesheet" href="${FONT_URL}" />
<style>${baseCss}</style>
<style>${PAGE_CSS}</style>
</head>
<body>
<main class="page">
<header class="page-head">
<h1 class="brand"><img src="/icon-128.png" alt="" width="40" height="40" />it-pulse</h1>
<div class="meta">${when}<span>소스 ${status.total}개 중 ${status.ok}개 수집 성공</span></div>
</header>
${renderBody(digest)}
${renderRecent(recent)}
${renderSlack(slack)}
</main>
</body>
</html>
`;
}
