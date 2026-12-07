import { expect, it } from "vitest";
import { scoreItems } from "../src/rank/score";
import type { Source } from "../src/types";
import { cand, H, src, T0 } from "./helpers";

const sources: Source[] = [
	src({ id: "hn", signal: "scored", weight: 1, category: "community" }),
	src({ id: "yt1", signal: "views", weight: 0.5, category: "video" }),
	src({ id: "yt2", signal: "views", weight: 0.5, category: "video" }),
	src({ id: "tr", signal: "rank", weight: 0.9, category: "github" }),
	src({ id: "tc", signal: "none", weight: 0.6, category: "media" }),
];
const lookup = (id: string) => sources.find((s) => s.id === id);
const by = (items: ReturnType<typeof scoreItems>, id: string) =>
	items.find((i) => i.c.externalId === id);

it("scores community items by log ratio within the source", () => {
	const out = scoreItems(
		[
			cand({ sourceId: "hn", externalId: "a", score: 100, comments: 20 }),
			cand({ sourceId: "hn", externalId: "b", score: 30, comments: 0 }),
		],
		lookup,
		T0,
	);
	expect(by(out, "a")?.position).toBe(1);
	expect(by(out, "b")?.position).toBeCloseTo(0.579, 3);
	expect(by(out, "b")?.itemScore).toBeCloseTo(0.579, 3);
});

it("compares YouTube videos across channels", () => {
	const out = scoreItems(
		[
			cand({ sourceId: "yt1", externalId: "v1", score: 9998, publishedAt: T0 }),
			cand({ sourceId: "yt2", externalId: "v2", score: 198, publishedAt: T0 }),
		],
		lookup,
		T0,
	);
	expect(by(out, "v1")?.position).toBe(1);
	expect(by(out, "v2")?.position).toBeCloseTo(0.5407, 3);
	expect(by(out, "v2")?.itemScore).toBeCloseTo(0.2703, 3);
});

it("uses page rank for trending and caps feeds without a signal", () => {
	const out = scoreItems(
		[
			...[1, 2, 3, 4].map((r) =>
				cand({
					sourceId: "tr",
					externalId: `r${r}`,
					rank: r,
					publishedAt: null,
				}),
			),
			cand({ sourceId: "tc", externalId: "n0", publishedAt: T0 }),
			cand({ sourceId: "tc", externalId: "n12", publishedAt: T0 - 12 * H }),
		],
		lookup,
		T0,
	);
	expect([1, 2, 3, 4].map((r) => by(out, `r${r}`)?.position)).toEqual([
		1, 0.75, 0.5, 0.25,
	]);
	expect(by(out, "r2")?.itemScore).toBeCloseTo(0.675, 6);
	expect(by(out, "n0")?.position).toBe(0.5);
	expect(by(out, "n12")?.itemScore).toBeCloseTo(0.225, 6);
});

it("drops stale dated items but keeps trending ones", () => {
	const out = scoreItems(
		[
			cand({
				sourceId: "hn",
				externalId: "old",
				score: 10,
				publishedAt: T0 - 49 * H,
			}),
			cand({ sourceId: "tc", externalId: "oldnews", publishedAt: T0 - 49 * H }),
			cand({
				sourceId: "tr",
				externalId: "repo",
				rank: 1,
				publishedAt: null,
				firstSeenAt: T0 - 400 * H,
			}),
			cand({
				sourceId: "tc",
				externalId: "nodate",
				publishedAt: null,
				firstSeenAt: T0 - 12 * H,
			}),
			cand({ sourceId: "gone", externalId: "x" }),
		],
		lookup,
		T0,
	);
	expect(out.map((i) => i.c.externalId).sort()).toEqual(["nodate", "repo"]);
	expect(by(out, "nodate")?.position).toBeCloseTo(0.375, 6);
});

it("keeps sent items in the comparison but not in the result", () => {
	const out = scoreItems(
		[
			cand({
				sourceId: "hn",
				externalId: "top",
				score: 100,
				comments: 20,
				sent: true,
			}),
			cand({ sourceId: "hn", externalId: "b", score: 30, comments: 0 }),
			cand({
				sourceId: "tr",
				externalId: "r1",
				rank: 1,
				publishedAt: null,
				sent: true,
			}),
			cand({ sourceId: "tr", externalId: "r3", rank: 3, publishedAt: null }),
		],
		lookup,
		T0,
	);
	expect(out.map((i) => i.c.externalId).sort()).toEqual(["b", "r3"]);
	expect(by(out, "b")?.position).toBeCloseTo(0.579, 3);
	expect(by(out, "r3")?.position).toBeCloseTo(1 / 3, 6);
});

it("never produces NaN or negative scores", () => {
	const out = scoreItems(
		[
			cand({
				sourceId: "hn",
				externalId: "future",
				score: 10,
				publishedAt: T0 + 5 * H,
			}),
			cand({ sourceId: "hn", externalId: "zero", score: 0, comments: 0 }),
			cand({ sourceId: "yt1", externalId: "noviews", score: null }),
			cand({
				sourceId: "tr",
				externalId: "norank",
				rank: null,
				publishedAt: null,
			}),
		],
		lookup,
		T0,
	);
	for (const i of out) {
		expect(Number.isFinite(i.itemScore)).toBe(true);
		expect(i.itemScore).toBeGreaterThanOrEqual(0);
		expect(i.position).toBeLessThanOrEqual(1);
	}
	expect(by(out, "future")?.position).toBe(1);
});

it("stays finite and in range for odd inputs", () => {
	const out = scoreItems(
		[
			cand({ sourceId: "hn", externalId: "neg", score: -50, comments: -5 }),
			cand({
				sourceId: "hn",
				externalId: "nan",
				score: Number.NaN,
				comments: null,
			}),
			cand({
				sourceId: "hn",
				externalId: "inf",
				score: Number.POSITIVE_INFINITY,
			}),
			cand({
				sourceId: "yt1",
				externalId: "allnull",
				score: null,
				comments: null,
			}),
			cand({ sourceId: "tr", externalId: "big", rank: 99, publishedAt: null }),
			cand({ sourceId: "tr", externalId: "zero", rank: 0, publishedAt: null }),
			cand({
				sourceId: "tr",
				externalId: "negrank",
				rank: -3,
				publishedAt: null,
			}),
			cand({ sourceId: "tc", externalId: "fut", publishedAt: T0 + 100 * H }),
		],
		lookup,
		T0,
	);
	expect(out.length).toBe(8);
	for (const i of out) {
		expect(Number.isFinite(i.itemScore)).toBe(true);
		expect(Number.isFinite(i.position)).toBe(true);
		expect(i.itemScore).toBeGreaterThanOrEqual(0);
		expect(i.position).toBeGreaterThanOrEqual(0);
		expect(i.position).toBeLessThanOrEqual(1);
	}
	expect(by(out, "fut")?.position).toBe(0.5);
});
