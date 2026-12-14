import {
	createExecutionContext,
	createScheduledController,
	waitOnExecutionContext,
} from "cloudflare:test";
import { beforeEach, expect, it, vi } from "vitest";
import * as db from "../src/db";
import { makeDeps } from "../src/deps";
import { buildDigest, runDigest } from "../src/digest";
import worker from "../src/index";
import type { RawItem } from "../src/types";
import { clearDb, H, T0, testEnv } from "./helpers";

const env = testEnv();
const deps = makeDeps(env);

async function seed(runId: number) {
	const at = T0 - 3 * H;
	const put = (sourceId: string, items: RawItem[]) =>
		db.upsertItems(env.DB, sourceId, runId, items, runId);
	await put("hn", [
		{
			externalId: "h1",
			url: "https://a.example/1",
			title: "one",
			score: 300,
			comments: 100,
			publishedAt: at,
		},
		{
			externalId: "h2",
			url: "https://a.example/2",
			title: "two",
			score: 200,
			comments: 0,
			publishedAt: at,
		},
		{
			externalId: "h3",
			url: "https://a.example/3",
			title: "three",
			score: 100,
			comments: 0,
			publishedAt: at,
		},
	]);
	await put(
		"github-trending",
		[1, 2, 3].map((r) => ({
			externalId: `o/r${r}`,
			url: `https://github.com/o/r${r}`,
			title: `o/r${r}`,
			rank: r,
		})),
	);
	await put("techcrunch", [
		{
			externalId: "t1",
			url: "https://a.example/1",
			title: "one again",
			publishedAt: T0 - H,
		},
		{
			externalId: "t2",
			url: "https://tc.example/2",
			title: "four",
			publishedAt: T0 - H,
		},
	]);
	await put("yt-fireship", [
		{
			externalId: "vid00000001",
			url: "https://www.youtube.com/watch?v=vid00000001",
			title: "five",
			score: 100000,
			publishedAt: at,
		},
	]);
	await db.recordSourceRun(env.DB, {
		runId,
		sourceId: "hn",
		attempt: 1,
		ok: true,
		itemCount: 3,
		error: null,
		durationMs: 1,
		createdAt: runId,
	});
}

beforeEach(() => clearDb(env.DB));

it("builds the top items within category caps and merges the same story", async () => {
	await seed(T0 - 600);
	const { digest, created } = await runDigest(env, T0, T0, deps);
	expect(created).toBe(true);
	expect(digest.status).toBe("done");
	expect(digest.items.map((i) => i.url)).toEqual([
		"https://a.example/1",
		"https://github.com/o/r1",
		"https://a.example/2",
		"https://github.com/o/r2",
		"https://www.youtube.com/watch?v=vid00000001",
		"https://tc.example/2",
	]);
	expect(digest.items.map((i) => i.rank)).toEqual([1, 2, 3, 4, 5, 6]);
	expect(digest.items[0]?.sources.map((s) => s.sourceId)).toEqual([
		"hn",
		"techcrunch",
	]);
	expect(digest.items[0]?.sources[0]).toMatchObject({
		name: "Hacker News",
		signal: "scored",
		score: 300,
		comments: 100,
	});
	expect(digest.items[0]?.summary).toBeNull();
	expect(
		await env.DB.prepare("SELECT COUNT(*) AS n FROM sent_keys").first("n"),
	).toBe(6);
});

it("runs a slot once", async () => {
	await seed(T0 - 600);
	const first = await runDigest(env, T0, T0, deps);
	const again = await runDigest(env, T0, T0 + 60, deps);
	expect(again.created).toBe(false);
	expect(again.digest.id).toBe(first.digest.id);
	expect(
		await env.DB.prepare("SELECT COUNT(*) AS n FROM digests").first("n"),
	).toBe(1);
});

it("does not repeat what an earlier slot sent", async () => {
	await seed(T0 - 600);
	await runDigest(env, T0, T0, deps);
	await seed(T0 + 6 * H - 600);
	const { digest } = await runDigest(env, T0 + 6 * H, T0 + 6 * H, deps);
	expect(digest.items.map((i) => i.url)).toEqual([
		"https://a.example/3",
		"https://github.com/o/r3",
	]);
});

it("saves nothing when there is no fresh run, so commit can fill the slot later", async () => {
	const spy = vi.spyOn(console, "error").mockImplementation(() => {});
	expect(await runDigest(env, T0, T0, deps)).toEqual({
		digest: null,
		created: false,
	});
	expect(spy).toHaveBeenCalledWith(
		`digest skipped: no fresh collect run (slot ${T0})`,
	);
	await seed(T0 - 2 * H);
	expect((await runDigest(env, T0, T0, deps)).digest).toBeNull();
	spy.mockRestore();
	expect(
		await env.DB.prepare("SELECT COUNT(*) AS n FROM digests").first("n"),
	).toBe(0);
	expect(
		await env.DB.prepare("SELECT COUNT(*) AS n FROM sent_keys").first("n"),
	).toBe(0);

	await seed(T0 - 600);
	const filled = await runDigest(env, T0, T0, deps);
	expect(filled.created).toBe(true);
	expect(filled.digest?.status).toBe("done");
});

it("saves an empty digest when a fresh run selects nothing", async () => {
	await db.recordSourceRun(env.DB, {
		runId: T0 - 600,
		sourceId: "hn",
		attempt: 1,
		ok: true,
		itemCount: 0,
		error: null,
		durationMs: 1,
		createdAt: T0 - 600,
	});
	const { digest, created } = await runDigest(env, T0, T0, deps);
	expect(created).toBe(true);
	expect(digest).toMatchObject({ status: "empty", items: [] });
});

it("excludes stale non-signal items but keeps rank-signal ones", async () => {
	const runId = T0 - 600;
	await db.upsertItems(
		env.DB,
		"hn",
		runId,
		[
			{
				externalId: "old",
				url: "https://a.example/old",
				title: "old",
				score: 999,
				publishedAt: T0 - 72 * H,
			},
			{
				externalId: "new",
				url: "https://a.example/new",
				title: "new",
				score: 5,
				publishedAt: T0 - H,
			},
		],
		runId,
	);
	await db.upsertItems(
		env.DB,
		"github-trending",
		runId,
		[
			{
				externalId: "o/r1",
				url: "https://github.com/o/r1",
				title: "o/r1",
				rank: 1,
			},
		],
		T0 - 90 * H,
	);
	await db.recordSourceRun(env.DB, {
		runId,
		sourceId: "hn",
		attempt: 1,
		ok: true,
		itemCount: 2,
		error: null,
		durationMs: 1,
		createdAt: runId,
	});
	const built = await buildDigest(env, T0, deps);
	const urls = built.items.map((i) => i.url);
	expect(urls).toContain("https://a.example/new");
	expect(urls).toContain("https://github.com/o/r1");
	expect(urls).not.toContain("https://a.example/old");
	const rows = await db.loadCandidates(env.DB, runId, {
		since: T0 - 48 * H,
		keepSourceIds: ["github-trending"],
	});
	expect(rows.map((r) => r.externalId).sort()).toEqual(["new", "o/r1"]);
});

it("previews without writing", async () => {
	await seed(T0 - 600);
	const built = await buildDigest(env, T0, deps);
	expect(built.items).toHaveLength(6);
	expect(built.runId).toBe(T0 - 600);
	expect(built.debug.length).toBeGreaterThanOrEqual(5);
	expect(built.debug[0]?.parts[0]).toMatchObject({
		sourceId: "hn",
		position: 1,
	});
	expect(
		await env.DB.prepare("SELECT COUNT(*) AS n FROM digests").first("n"),
	).toBe(0);
	expect(
		await env.DB.prepare("SELECT COUNT(*) AS n FROM sent_keys").first("n"),
	).toBe(0);
});

it("the digest cron saves a digest for its slot", async () => {
	const at = Date.UTC(2026, 11, 8, 0, 0);
	await seed(at / 1000 - 600);
	const ctx = createExecutionContext();
	await worker.scheduled?.(
		createScheduledController({ scheduledTime: at, cron: "0 0,6 * * *" }),
		env,
		ctx,
	);
	await waitOnExecutionContext(ctx);
	expect(
		await env.DB.prepare("SELECT COUNT(*) AS n FROM digests WHERE slot = ?1")
			.bind(at / 1000)
			.first("n"),
	).toBe(1);
});
