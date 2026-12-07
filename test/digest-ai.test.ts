import { beforeEach, expect, it, vi } from "vitest";
import type { AiLabels, Labeler } from "../src/ai/label";
import * as db from "../src/db";
import { makeDeps } from "../src/deps";
import { buildDigest } from "../src/digest";
import { clearDb, H, T0, testEnv } from "./helpers";

const env = testEnv();
const at = T0 - 3 * H;

beforeEach(async () => {
	await clearDb(env.DB);
	await db.upsertItems(
		env.DB,
		"hn",
		T0 - 600,
		[
			{
				externalId: "h1",
				url: "https://a.example/1",
				title: "Foo 3.0 released",
				score: 300,
				comments: 0,
				publishedAt: at,
			},
			{
				externalId: "h2",
				url: "https://a.example/2",
				title: "plain two",
				score: 200,
				comments: 0,
				publishedAt: at,
			},
			{
				externalId: "h3",
				url: "https://a.example/3",
				title: "plain three",
				score: 100,
				comments: 0,
				publishedAt: at,
			},
		],
		T0 - 600,
	);
	await db.upsertItems(
		env.DB,
		"techcrunch",
		T0 - 600,
		[
			{
				externalId: "t1",
				url: "https://tc.example/foo",
				title: "Foo ships version 3",
				publishedAt: T0 - H,
			},
		],
		T0 - 600,
	);
	await db.recordSourceRun(env.DB, {
		runId: T0 - 600,
		sourceId: "hn",
		attempt: 1,
		ok: true,
		itemCount: 3,
		error: null,
		durationMs: 1,
		createdAt: T0 - 600,
	});
});

const labels = (over: Partial<AiLabels> = {}): AiLabels => ({
	groups: [],
	items: new Map(),
	...over,
});

it("applies merges, interest flags, sent flags and summaries from the labeler", async () => {
	const seen: string[][] = [];
	const labeler: Labeler = async (stories) => {
		seen.push(stories.map((s) => s.primary.c.title));
		const idx = (t: string) =>
			stories.findIndex((s) => s.primary.c.title === t);
		return labels({
			groups: [[idx("Foo 3.0 released"), idx("Foo ships version 3")]],
			items: new Map([
				[
					idx("Foo 3.0 released"),
					{
						interest: true,
						alreadySent: false,
						summary: "Foo 3.0이 공개됐다.",
					},
				],
				[
					idx("plain two"),
					{ interest: false, alreadySent: true, summary: "둘" },
				],
			]),
		});
	};
	// something was sent recently, so already_sent flags are honored
	await db.saveDigest(env.DB, {
		slot: T0 - 6 * H,
		runId: null,
		status: "done",
		aiUsed: false,
		items: [
			{
				rank: 1,
				title: "plain two earlier",
				url: "https://z.example/2",
				summary: null,
				score: 1,
				sources: [],
			},
		],
		keys: [],
		debug: [],
		createdAt: T0 - 6 * H,
	});
	const built = await buildDigest(env, T0, { ...makeDeps(env), labeler });
	expect(seen[0]).toHaveLength(4);
	expect(built.aiUsed).toBe(true);
	expect(built.items.map((i) => i.title)).toEqual([
		"Foo 3.0 released",
		"plain three",
	]);
	expect(built.items[0]?.sources.map((s) => s.sourceId)).toEqual([
		"hn",
		"techcrunch",
	]);
	expect(built.items[0]?.summary).toBe("Foo 3.0이 공개됐다.");
	expect(built.items[0]?.score).toBeCloseTo(
		1 + 0.5 * (0.6 * 0.5 * (1 - 1 / 48)) + 0.15,
		6,
	);
	expect(built.keys).toContain("tc.example/foo");
});

it("falls back to rules when the labeler fails", async () => {
	const rules = await buildDigest(
		env,
		T0,
		makeDeps(testEnv({ AI_ENABLED: "false" })),
	);
	const spy = vi.spyOn(console, "error").mockImplementation(() => {});
	for (const labeler of [
		async () => null,
		async () => {
			throw new Error("boom");
		},
	] as Labeler[]) {
		const built = await buildDigest(env, T0, { ...makeDeps(env), labeler });
		expect(built.aiUsed).toBe(false);
		expect(built.items).toEqual(rules.items);
	}
	expect(spy).toHaveBeenCalledTimes(1);
	expect(JSON.stringify(spy.mock.calls)).not.toContain("Foo");
	spy.mockRestore();
	expect(rules.items.every((i) => i.summary === null)).toBe(true);
});

it("falls back to rules when recentSentTitles throws", async () => {
	const rules = await buildDigest(
		env,
		T0,
		makeDeps(testEnv({ AI_ENABLED: "false" })),
	);
	const spy = vi.spyOn(console, "error").mockImplementation(() => {});
	// only the sent-titles query fails
	const real = env.DB;
	const wrapped = {
		prepare: (q: string) => {
			if (q.includes("digest_items di")) throw new Error("db");
			return real.prepare(q);
		},
	} as unknown as D1Database;
	const built = await buildDigest({ ...env, DB: wrapped }, T0, {
		...makeDeps(env),
		labeler: async () => labels(),
	});
	expect(built.aiUsed).toBe(false);
	expect(built.items).toEqual(rules.items);
	expect(spy).toHaveBeenCalledTimes(1);
	spy.mockRestore();
});

it("does not create a labeler when AI is off", () => {
	expect(makeDeps(testEnv({ AI_ENABLED: "false" })).labeler).toBeUndefined();
	expect(
		makeDeps(testEnv({ AI_ENABLED: "true", AI: {} as Ai })).labeler,
	).toBeTypeOf("function");
	expect(vi.mocked(fetch)).not.toHaveBeenCalled();
});

it("ignores already_sent when nothing was sent recently", async () => {
	const label = (alreadySent: boolean): AiLabels => ({
		groups: [],
		items: new Map([[0, { interest: false, alreadySent, summary: null }]]),
	});
	const run = (alreadySent: boolean) =>
		buildDigest(env, T0, {
			...makeDeps(env),
			labeler: async () => label(alreadySent),
		});
	const base = await run(false);
	expect(await run(true)).toEqual(base);
	// with something sent recently the flag still drops the story
	await db.saveDigest(env.DB, {
		slot: T0 - 6 * H,
		runId: null,
		status: "done",
		aiUsed: false,
		items: [
			{
				rank: 1,
				title: "earlier",
				url: "https://z.example/1",
				summary: null,
				score: 1,
				sources: [],
			},
		],
		keys: ["z.example/1"],
		debug: [],
		createdAt: T0 - 6 * H,
	});
	const dropped = await run(true);
	expect(dropped.items.map((i) => i.url)).not.toEqual(
		base.items.map((i) => i.url),
	);
});
