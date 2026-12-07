import { CONFIG } from "../config";
import { plainText } from "../text";
import type { RawItem } from "../types";

type Obj = Record<string, unknown>;

function isObj(v: unknown): v is Obj {
	return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** 유한한 숫자이거나 숫자로 읽히는 문자열이면 그 값, 아니면 undefined. */
function num(v: unknown): number | undefined {
	if (typeof v === "number") return Number.isFinite(v) ? v : undefined;
	if (typeof v === "string" && v.trim() !== "") {
		const n = Number(v);
		return Number.isFinite(n) ? n : undefined;
	}
	return undefined;
}

function str(v: unknown): string {
	return typeof v === "string" ? v.trim() : "";
}

function id(v: unknown): string {
	if (typeof v === "string") return v.trim();
	if (typeof v === "number" && Number.isFinite(v)) return String(v);
	return "";
}

function httpUrl(v: unknown): string {
	const s = str(v);
	return /^https?:\/\//i.test(s) ? s : "";
}

function isoToSec(v: unknown): number | undefined {
	const s = str(v);
	if (!s) return undefined;
	const ms = Date.parse(s);
	return Number.isNaN(ms) ? undefined : Math.floor(ms / 1000);
}

function put(
	item: RawItem,
	key: "score" | "comments" | "publishedAt",
	v: number | undefined,
) {
	if (v !== undefined) item[key] = v;
}

function array(json: string, what: string): unknown[] {
	const data: unknown = JSON.parse(json);
	if (!Array.isArray(data)) throw new Error(`${what}: expected a JSON array`);
	return data;
}

export function parseHn(json: string): RawItem[] {
	const data: unknown = JSON.parse(json);
	if (!isObj(data) || !Array.isArray(data.hits)) {
		throw new Error("hn: expected an object with a hits array");
	}
	const items: RawItem[] = [];
	for (const h of data.hits) {
		if (!isObj(h)) continue;
		const externalId = id(h.objectID);
		const title = str(h.title);
		if (!externalId || !title) continue;
		const url =
			httpUrl(h.url) ||
			`https://news.ycombinator.com/item?id=${encodeURIComponent(externalId)}`;
		const item: RawItem = { externalId, url, title };
		put(item, "score", num(h.points));
		put(item, "comments", num(h.num_comments));
		put(item, "publishedAt", num(h.created_at_i));
		items.push(item);
	}
	return items;
}

export function parseLobsters(json: string): RawItem[] {
	const items: RawItem[] = [];
	for (const s of array(json, "lobsters")) {
		if (!isObj(s)) continue;
		const externalId = id(s.short_id);
		const title = str(s.title);
		const url = httpUrl(s.url) || httpUrl(s.comments_url);
		if (!externalId || !title || !url) continue;
		const item: RawItem = { externalId, url, title };
		put(item, "score", num(s.score));
		put(item, "comments", num(s.comment_count));
		put(item, "publishedAt", isoToSec(s.created_at));
		items.push(item);
	}
	return items;
}

export function parseDevto(json: string): RawItem[] {
	const items: RawItem[] = [];
	for (const a of array(json, "devto")) {
		if (!isObj(a)) continue;
		const externalId = id(a.id);
		const title = str(a.title);
		const url = httpUrl(a.url);
		if (!externalId || !title || !url) continue;
		const item: RawItem = { externalId, url, title };
		const description = plainText(str(a.description), CONFIG.textMaxChars);
		if (description) item.description = description;
		put(item, "score", num(a.positive_reactions_count));
		put(item, "comments", num(a.comments_count));
		put(item, "publishedAt", isoToSec(a.published_at));
		items.push(item);
	}
	return items;
}
