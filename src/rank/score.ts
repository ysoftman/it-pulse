import { CONFIG } from "../config";
import type { Candidate, Source } from "../types";

export interface ScoredItem {
	c: Candidate;
	source: Source;
	position: number;
	itemScore: number;
}

/** null, NaN, Infinity는 0으로, 음수는 0으로 본다. */
function nonNeg(n: number | null | undefined): number {
	return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0;
}

function clamp01(n: number): number {
	return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
}

interface Row {
	c: Candidate;
	source: Source;
	age: number;
	group: string;
	v: number;
}

export function scoreItems(
	cands: Candidate[],
	lookup: (sourceId: string) => Source | undefined,
	now: number,
): ScoredItem[] {
	const rows: Row[] = [];
	for (const c of cands) {
		const source = lookup(c.sourceId);
		if (!source) continue;
		const age = Math.max(0, now - (c.publishedAt ?? c.firstSeenAt)) / 3600;
		if (source.signal !== "rank" && age > CONFIG.freshHours) continue;
		const group = source.signal === "views" ? "views" : source.id;
		let v = 0;
		if (source.signal === "scored") {
			v =
				(nonNeg(c.score) + nonNeg(c.comments) * CONFIG.commentWeight) /
				(age + CONFIG.ageOffsetHours) ** CONFIG.gravity;
		} else if (source.signal === "views") {
			v = nonNeg(c.score) / (age + CONFIG.ageOffsetHours);
		}
		rows.push({ c, source, age, group, v: nonNeg(v) });
	}

	const maxV = new Map<string, number>();
	const count = new Map<string, number>();
	const maxRank = new Map<string, number>();
	for (const r of rows) {
		maxV.set(r.group, Math.max(maxV.get(r.group) ?? 0, r.v));
		count.set(r.group, (count.get(r.group) ?? 0) + 1);
		maxRank.set(r.group, Math.max(maxRank.get(r.group) ?? 0, nonNeg(r.c.rank)));
	}

	const out: ScoredItem[] = [];
	for (const r of rows) {
		let position = 0;
		switch (r.source.signal) {
			case "scored":
			case "views": {
				const m = maxV.get(r.group) ?? 0;
				position = m > 0 ? Math.log1p(r.v) / Math.log1p(m) : 0;
				break;
			}
			case "rank": {
				const n = Math.max(count.get(r.group) ?? 0, maxRank.get(r.group) ?? 0);
				const rank = r.c.rank;
				position =
					typeof rank === "number" && Number.isFinite(rank) && n > 0
						? 1 - (rank - 1) / n
						: 0;
				break;
			}
			case "none":
				position =
					CONFIG.noSignalCap * Math.max(0, 1 - r.age / CONFIG.freshHours);
				break;
		}
		position = clamp01(position);
		if (r.c.sent) continue;
		out.push({
			c: r.c,
			source: r.source,
			position,
			itemScore: nonNeg(r.source.weight) * position,
		});
	}
	return out;
}
