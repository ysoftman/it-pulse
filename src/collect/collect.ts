import { CONFIG } from "../config";
import { clip } from "../text";
import type { RawItem, Source } from "../types";
import { PARSERS } from "./parsers";

export interface CollectDeps {
	fetch: typeof fetch;
}

const NOTABLE_RELEASE = /^(?:[a-z][a-z0-9]*-)?v?\d+\.\d+(?:\.0)?$/i;

export function isNotableRelease(tag: string): boolean {
	return NOTABLE_RELEASE.test(tag);
}

export async function collectSource(
	source: Source,
	deps: CollectDeps,
): Promise<RawItem[]> {
	const res = await deps.fetch(source.url, {
		headers: { "user-agent": CONFIG.userAgent },
		signal: AbortSignal.timeout(CONFIG.fetchTimeoutMs),
	});
	if (!res.ok) throw new Error(`HTTP ${res.status}`);

	let items = await PARSERS[source.parser](res, source);
	if (items.length === 0) throw new Error("no items");

	if (source.parser === "releases") {
		items = items
			.filter((i) => isNotableRelease(i.url.split("/").pop() ?? ""))
			.map((i) => ({ ...i, title: `${source.name} ${i.title}` }));
	}

	const out: RawItem[] = [];
	for (const item of items) {
		if (!/^https?:\/\//.test(item.url)) continue;
		const { description, ...rest } = item;
		const next: RawItem = {
			...rest,
			title: clip(item.title, CONFIG.textMaxChars),
		};
		const desc = description ? clip(description, CONFIG.textMaxChars) : "";
		if (desc) next.description = desc;
		out.push(next);
	}
	return out.slice(0, CONFIG.maxItemsPerSource);
}
