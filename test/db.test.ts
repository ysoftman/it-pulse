import { env } from "cloudflare:workers";
import { beforeEach, expect, it } from "vitest";
import * as db from "../src/db";
import type { NewDigest, RawItem } from "../src/types";
import { clearDb, H, T0 } from "./helpers";

const D = env.DB;
const raw = (n: number, over: Partial<RawItem> = {}): RawItem => ({
	externalId: `e${n}`,
	url: `https://a.example/${n}`,
	title: `title ${n}`,
	...over,
});
const digest = (over: Partial<NewDigest> = {}): NewDigest => ({
	slot: T0,
	runId: T0 - 600,
	status: "done",
	aiUsed: false,
	createdAt: T0,
	debug: [],
	keys: ["a.example/1", "b.example/x"],
	items: [
		{
			rank: 1,
			title: "title 1",
			url: "https://a.example/1",
			summary: null,
			score: 1.2,
			sources: [
				{
					sourceId: "hn",
					name: "Hacker News",
					signal: "scored",
					url: "https://a.example/1",
					score: 10,
					comments: 2,
					rank: null,
				},
			],
		},
	],
	...over,
});

beforeEach(() => clearDb(D));

it("inserts, then updates without touching first_seen_at", async () => {
	await db.upsertItems(D, "hn", 100, [raw(1, { score: 5 }), raw(2)], T0);
	await db.upsertItems(D, "hn", 200, [raw(1, { score: 9 })], T0 + H);
	const rows = await D.prepare(
		"SELECT external_id, score, first_seen_at, last_run_id, story_key FROM items ORDER BY external_id",
	).all();
	expect(rows.results).toEqual([
		{
			external_id: "e1",
			score: 9,
			first_seen_at: T0,
			last_run_id: 200,
			story_key: "a.example/1",
		},
		{
			external_id: "e2",
			score: null,
			first_seen_at: T0,
			last_run_id: 100,
			story_key: "a.example/2",
		},
	]);
});

it("writes 60 items in one call", async () => {
	await db.upsertItems(
		D,
		"hn",
		100,
		Array.from({ length: 60 }, (_, i) => raw(i)),
		T0,
	);
	expect(await D.prepare("SELECT COUNT(*) AS n FROM items").first("n")).toBe(
		60,
	);
});

it("loads one run and marks sent stories", async () => {
	await db.upsertItems(D, "hn", 100, [raw(1), raw(2)], T0);
	await db.upsertItems(D, "lobsters", 200, [raw(3)], T0);
	await db.saveDigest(D, digest());
	const c = await db.loadCandidates(D, 100);
	expect(c.map((x) => [x.externalId, x.sent])).toEqual([
		["e1", true],
		["e2", false],
	]);
	expect(c[0]).toMatchObject({
		sourceId: "hn",
		storyKey: "a.example/1",
		firstSeenAt: T0,
		description: null,
	});
});

it("saves a slot once", async () => {
	const id = await db.saveDigest(D, digest());
	expect(id).toBeTypeOf("number");
	expect(await db.saveDigest(D, digest({ keys: ["c.example/z"] }))).toBeNull();
	expect(
		await D.prepare("SELECT COUNT(*) AS n FROM sent_keys").first("n"),
	).toBe(2);
	const view = await db.getDigestBySlot(D, T0);
	expect(view).toMatchObject({
		id,
		slot: T0,
		status: "done",
		aiUsed: false,
		slackStatus: "skipped",
	});
	expect(view?.items[0]?.sources[0]?.name).toBe("Hacker News");
	expect(view?.debug).toBeUndefined();
	expect((await db.getDigest(D, "latest", true))?.debug).toEqual([]);
	expect(await db.getDigest(D, 9999, false)).toBeNull();
});

it("lists digests newest first and updates slack status", async () => {
	const a = await db.saveDigest(D, digest());
	const b = await db.saveDigest(D, digest({ slot: T0 + 6 * H, keys: [] }));
	expect(await db.listDigests(D, 10)).toEqual([
		{ id: b, slot: T0 + 6 * H },
		{ id: a, slot: T0 },
	]);
	await db.setSlackStatus(D, a as number, "sent");
	expect((await db.getDigest(D, a as number, false))?.slackStatus).toBe("sent");
	expect(await db.recentSentTitles(D, T0 - H)).toEqual(["title 1", "title 1"]);
});

it("reports the last attempt of each source in the latest run", async () => {
	const run = {
		runId: 100,
		sourceId: "hn",
		attempt: 1,
		ok: false,
		itemCount: 0,
		error: "HTTP 500",
		durationMs: 10,
		createdAt: T0,
	};
	await db.recordSourceRun(D, run);
	await db.recordSourceRun(D, {
		...run,
		attempt: 2,
		ok: true,
		itemCount: 30,
		error: null,
	});
	await db.recordSourceRun(D, { ...run, runId: 50, sourceId: "lobsters" });
	expect(await db.latestRunId(D)).toBe(100);
	const s = await db.sourceStatus(D);
	expect(s.runId).toBe(100);
	expect(s.runs).toEqual([
		{ ...run, attempt: 2, ok: true, itemCount: 30, error: null },
	]);
});

it("prunes by retention", async () => {
	const day = 24 * H;
	await db.upsertItems(D, "hn", 1, [raw(1)], T0 - 15 * day);
	await db.upsertItems(D, "hn", 2, [raw(2)], T0 - 13 * day);
	await db.saveDigest(
		D,
		digest({
			slot: T0 - 31 * day,
			createdAt: T0 - 31 * day,
			keys: ["old.example/k"],
		}),
	);
	await db.prune(D, T0);
	expect(
		await D.prepare("SELECT external_id FROM items")
			.all()
			.then((r) => r.results),
	).toEqual([{ external_id: "e2" }]);
	expect(
		await D.prepare("SELECT COUNT(*) AS n FROM sent_keys").first("n"),
	).toBe(0);
});

it("does not let an older run roll back a newer upsert", async () => {
	await db.upsertItems(D, "hn", 200, [raw(1, { title: "new" })], T0);
	await db.upsertItems(D, "hn", 100, [raw(1, { title: "old" })], T0);
	expect(
		await D.prepare("SELECT title, last_run_id FROM items").first(),
	).toEqual({ title: "new", last_run_id: 200 });
	await db.upsertItems(D, "hn", 200, [raw(1, { title: "same run" })], T0);
	await db.upsertItems(D, "hn", 300, [raw(1, { title: "newest" })], T0);
	expect(
		await D.prepare("SELECT title, last_run_id FROM items").first(),
	).toEqual({ title: "newest", last_run_id: 300 });
});
