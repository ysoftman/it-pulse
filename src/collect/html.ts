import { decodeEntities } from "../text";
import type { RawItem } from "../types";

const GEEKNEWS_ORIGIN = "https://news.hada.io/";

function oneLine(s: string): string {
	return decodeEntities(s).replace(/\s+/g, " ").trim();
}

function toInt(s: string | null | undefined): number | undefined {
	if (s === null || s === undefined) return undefined;
	const t = s.replace(/,/g, "").trim();
	if (!/^\d+$/.test(t)) return undefined;
	return Number(t);
}

/** 요소의 글자 조각을 모아 둔다. 요소가 끝나면 text()로 읽는다. */
function collector(): {
	handler: (t: { text: string }) => void;
	text: () => string;
	reset: () => void;
} {
	let buf = "";
	return {
		handler: (t) => {
			buf += t.text;
		},
		text: () => buf,
		reset: () => {
			buf = "";
		},
	};
}

export async function parseGithubTrending(res: Response): Promise<RawItem[]> {
	const items: RawItem[] = [];
	let repo: string | undefined;
	let desc = "";
	let descSeen = false;
	let all = "";
	let rank = 0;
	let open = false;
	let collecting = false;

	const finish = () => {
		if (!open) return;
		open = false;
		if (!repo) return;
		const item: RawItem = {
			externalId: repo,
			url: `https://github.com/${repo}`,
			title: repo,
			rank,
		};
		const description = oneLine(desc);
		if (description) item.description = description;
		const m = /([\d,]+)\s+stars?\s+today/.exec(oneLine(all));
		const score = toInt(m?.[1]);
		if (score !== undefined) item.score = score;
		items.push(item);
	};

	const rewriter = new HTMLRewriter()
		.on("article.Box-row", {
			element(el) {
				open = true;
				rank++;
				repo = undefined;
				desc = "";
				descSeen = false;
				all = "";
				el.onEndTag(finish);
			},
			text(t) {
				if (open) all += t.text;
			},
		})
		.on("article.Box-row h2 a", {
			element(el) {
				if (repo !== undefined) return;
				const href = (el.getAttribute("href") ?? "").trim();
				const m = /^\/([^/\s?#]+)\/([^/\s?#]+)$/.exec(href);
				if (m) repo = `${m[1]}/${m[2]}`;
			},
		})
		.on("article.Box-row p", {
			element(el) {
				if (descSeen) return;
				descSeen = true;
				desc = "";
				collecting = true; // 첫 p의 글자만 모은다.
				el.onEndTag(() => {
					collecting = false;
				});
			},
			text(t) {
				if (collecting) desc += t.text;
			},
		});

	await rewriter.transform(res).arrayBuffer();
	finish();
	return items;
}

export async function parseGeekNews(res: Response): Promise<RawItem[]> {
	const items: RawItem[] = [];
	let id: string | undefined;
	let href: string | undefined;
	const title = collector();
	const desc = collector();
	let descSeen = false;
	let descOpen = false;
	let points: number | undefined;
	const pointsText = collector();
	let timestamp: number | undefined;
	let comments: number | undefined;
	let open = false;

	const finish = () => {
		if (!open) return;
		open = false;
		const t = oneLine(title.text());
		if (!id || !href || !t) return;
		const url = /^https?:\/\//i.test(href)
			? href
			: /^[a-z][a-z0-9+.-]*:/i.test(href)
				? ""
				: new URL(href, GEEKNEWS_ORIGIN).toString();
		if (!/^https?:\/\//i.test(url)) return;
		const item: RawItem = { externalId: id, url, title: t };
		const d = oneLine(desc.text());
		if (d) item.description = d;
		points = toInt(pointsText.text());
		if (points !== undefined) item.score = points;
		if (comments !== undefined) item.comments = comments;
		if (timestamp !== undefined) item.publishedAt = timestamp;
		items.push(item);
	};

	const rewriter = new HTMLRewriter()
		.on("div.topic_row", {
			element(el) {
				finish();
				open = true;
				id = el.getAttribute("data-topic-state-id")?.trim() || undefined;
				href = undefined;
				title.reset();
				desc.reset();
				pointsText.reset();
				descSeen = false;
				descOpen = false;
				points = undefined;
				timestamp = undefined;
				comments = undefined;
			},
		})
		.on("div.topic_row a.topic-title-link", {
			element(el) {
				if (href !== undefined) return;
				const h = el.getAttribute("href")?.trim();
				if (h) href = decodeEntities(h);
			},
		})
		.on("div.topic_row h2.topic-title-heading", { text: title.handler })
		.on("div.topic_row div.topicdesc a", {
			element() {
				descOpen = !descSeen;
				descSeen = true;
			},
			text(t) {
				if (descOpen) desc.handler(t);
			},
		})
		.on('div.topic_row div.topicinfo span[id^="tp"]', {
			element() {
				pointsText.reset();
			},
			text: pointsText.handler,
		})
		.on("div.topic_row div.topicinfo time", {
			element(el) {
				if (timestamp !== undefined) return;
				timestamp = toInt(el.getAttribute("data-timestamp"));
			},
		})
		.on("div.topic_row div.topicinfo a[data-topic-comment-count]", {
			element(el) {
				if (comments !== undefined) return;
				comments = toInt(el.getAttribute("data-topic-comment-count"));
			},
		});

	await rewriter.transform(res).arrayBuffer();
	finish();
	return items;
}
