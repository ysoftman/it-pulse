import { CONFIG, INTERESTS } from "../config";
import type { Category } from "../types";
import type { ScoredItem } from "./score";

export interface Story {
	key: string;
	keys: string[];
	items: ScoredItem[];
	primary: ScoredItem;
	category: Category;
	text: string;
	interest: boolean;
	summary: string | null;
	score: number;
	latestAt: number;
}

export interface GroupOptions {
	merges?: string[][];
	interest?: (s: { keys: string[]; text: string }) => boolean;
}

function escapeRegex(s: string): string {
	return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const isAscii = (s: string) => !/[\u0080-￿]/.test(s);

const asciiKeywords: string[] = [];
const otherKeywords: string[] = [];
for (const interest of INTERESTS) {
	for (const k of interest.keywords) {
		if (isAscii(k)) asciiKeywords.push(escapeRegex(k));
		else otherKeywords.push(k);
	}
}
// one regex for every English keyword, built once at module load
const asciiPattern = new RegExp(`\\b(?:${asciiKeywords.join("|")})\\b`, "i");

export function matchInterest(text: string): boolean {
	return asciiPattern.test(text) || otherKeywords.some((k) => text.includes(k));
}

export function groupStories(
	items: ScoredItem[],
	opts: GroupOptions = {},
): Story[] {
	// union-find over story keys; the first-seen key stays the root
	const parent = new Map<string, string>();
	const find = (k: string): string => {
		let root = k;
		while (parent.get(root) !== root) root = parent.get(root) as string;
		return root;
	};
	for (const it of items) {
		if (!parent.has(it.c.storyKey)) parent.set(it.c.storyKey, it.c.storyKey);
	}
	for (const group of opts.merges ?? []) {
		const present = group.filter((k) => parent.has(k));
		const first = present[0];
		if (first === undefined) continue;
		for (const k of present.slice(1)) {
			const ra = find(first);
			const rb = find(k);
			if (ra !== rb) parent.set(rb, ra);
		}
	}

	const buckets = new Map<string, ScoredItem[]>();
	for (const it of items) {
		const root = find(it.c.storyKey);
		const list = buckets.get(root);
		if (list) list.push(it);
		else buckets.set(root, [it]);
	}

	const built: { story: Story; order: number }[] = [];
	for (const members of buckets.values()) {
		const keys = [...new Set(members.map((m) => m.c.storyKey))];
		// best item per source (earlier input wins on ties), then best-first
		const best = new Map<string, ScoredItem>();
		for (const m of members) {
			const cur = best.get(m.source.id);
			if (!cur || m.itemScore > cur.itemScore) best.set(m.source.id, m);
		}
		const kept = [...best.values()]
			.map((it, i) => ({ it, i }))
			.sort((a, b) => b.it.itemScore - a.it.itemScore || a.i - b.i)
			.map((x) => x.it);
		const primary = kept[0] as ScoredItem;
		const text = kept
			.flatMap((k) => [k.c.title, k.c.description])
			.filter((s): s is string => !!s)
			.join(" ");
		const interest = opts.interest
			? opts.interest({ keys, text })
			: matchInterest(text);
		const rest = kept.slice(1).reduce((sum, k) => sum + k.itemScore, 0);
		const score =
			primary.itemScore +
			CONFIG.corroboration * rest +
			(interest ? CONFIG.interestBonus : 0);
		const latestAt = Math.max(
			...kept.map((k) => k.c.publishedAt ?? k.c.firstSeenAt),
		);
		built.push({
			story: {
				key: keys[0] as string,
				keys,
				items: kept,
				primary,
				category: primary.source.category,
				text,
				interest,
				summary: null,
				score,
				latestAt,
			},
			order: built.length,
		});
	}
	return built
		.sort(
			(a, b) =>
				b.story.score - a.story.score ||
				b.story.latestAt - a.story.latestAt ||
				a.order - b.order,
		)
		.map((b) => b.story);
}

export function selectTop(
	stories: Story[],
	n: number = CONFIG.topN,
	maxPerCategory: number = CONFIG.maxPerCategory,
): Story[] {
	const out: Story[] = [];
	const perCategory = new Map<Category, number>();
	for (const s of stories) {
		if (out.length >= n) break;
		const used = perCategory.get(s.category) ?? 0;
		if (used >= maxPerCategory) continue;
		perCategory.set(s.category, used + 1);
		out.push(s);
	}
	return out;
}
