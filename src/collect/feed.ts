import { CONFIG } from "../config";
import { decodeEntities, plainText } from "../text";
import type { RawItem } from "../types";

const CDATA = /<!\[CDATA\[([\s\S]*?)\]\]>/g;

function unwrap(s: string): string {
	return s.replace(CDATA, "$1");
}

function tagRe(name: string): RegExp {
	return new RegExp(`<${name}(\\s[^>]*)?>([\\s\\S]*?)</${name}>`);
}

/** 태그 안의 원문(CDATA만 벗김). 없거나 자기 닫힘이면 undefined. */
function inner(block: string, name: string): string | undefined {
	const m = tagRe(name).exec(block);
	if (!m || m[1]?.trimEnd().endsWith("/")) return undefined;
	return unwrap(m[2] ?? "");
}

function attr(attrs: string, name: string): string | undefined {
	const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(
		attrs,
	);
	const v = m?.[1] ?? m?.[2];
	return v === undefined ? undefined : decodeEntities(v);
}

function oneLine(s: string): string {
	return decodeEntities(s).replace(/\s+/g, " ").trim();
}

function isHttp(u: string): boolean {
	return /^https?:\/\//i.test(u);
}

function findLink(block: string): string | undefined {
	let alternate: string | undefined;
	let plain: string | undefined;
	for (const m of block.matchAll(/<link(\s[^>]*?)?(\/?)>/g)) {
		const attrs = m[1] ?? "";
		const href = attr(attrs, "href");
		if (href !== undefined) {
			const rel = attr(attrs, "rel");
			if (rel === "alternate") alternate ??= href.trim();
			else if (rel === undefined) plain ??= href.trim();
		} else if (m[2] !== "/") {
			const end = block.indexOf("</link>", (m.index ?? 0) + m[0].length);
			if (end >= 0) {
				const text = oneLine(
					unwrap(block.slice((m.index ?? 0) + m[0].length, end)),
				);
				if (text) plain ??= text;
			}
		}
	}
	return alternate ?? plain;
}

function findTime(block: string): number | undefined {
	for (const name of ["pubDate", "published", "dc:date", "updated"]) {
		const raw = inner(block, name);
		if (raw === undefined) continue;
		const ms = Date.parse(oneLine(raw));
		if (!Number.isNaN(ms)) return Math.floor(ms / 1000);
	}
	return undefined;
}

function parseBlock(block: string): RawItem | null {
	const rawTitle = inner(block, "title");
	const title = rawTitle === undefined ? "" : oneLine(rawTitle);
	const url = findLink(block);
	if (!title || !url || !isHttp(url)) return null;

	let externalId = url;
	for (const name of ["yt:videoId", "guid", "id"]) {
		const raw = inner(block, name);
		const v = raw === undefined ? "" : oneLine(raw);
		if (v) {
			externalId = v;
			break;
		}
	}

	const item: RawItem = { externalId, url, title };

	for (const name of [
		"description",
		"summary",
		"media:description",
		"content",
	]) {
		const raw = inner(block, name);
		if (raw === undefined) continue;
		const text = plainText(raw, CONFIG.textMaxChars);
		if (text) {
			item.description = text;
			break;
		}
	}

	const publishedAt = findTime(block);
	if (publishedAt !== undefined) item.publishedAt = publishedAt;

	const views = /<media:statistics\s[^>]*?views\s*=\s*["'](\d+)["']/.exec(
		block,
	);
	if (views?.[1] !== undefined) {
		const n = Number(views[1]);
		if (Number.isFinite(n)) item.score = n;
	}
	return item;
}

/** XML 전체를 파싱하지 않고 item/entry 블록만 앞에서부터 읽는다. */
export function parseFeed(xml: string, limit: number): RawItem[] {
	const items: RawItem[] = [];
	const open = /<(item|entry)[\s>]/g;
	let pos = 0;
	while (items.length < limit) {
		open.lastIndex = pos;
		const m = open.exec(xml);
		if (!m) break;
		const name = m[1] as string;
		const close = `</${name}>`;
		const end = xml.indexOf(close, m.index);
		if (end < 0) break;
		pos = end + close.length;
		const item = parseBlock(xml.slice(m.index, end));
		if (item) items.push(item);
	}
	return items;
}
