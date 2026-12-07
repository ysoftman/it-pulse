import {
	createExecutionContext,
	createMessageBatch,
	createScheduledController,
	getQueueResult,
	waitOnExecutionContext,
} from "cloudflare:test";
import { beforeEach, expect, it, vi } from "vitest";
import { enqueueCollect, handleCollectMessage } from "../src/collect/pipeline";
import type { CollectMessage } from "../src/env";
import worker from "../src/index";
import { SOURCES } from "../src/sources";
import { clearDb, fakeFetch, T0, testEnv } from "./helpers";

const HN = JSON.stringify({
	hits: [
		{
			objectID: "1",
			title: "one",
			url: "https://a.example/1",
			points: 10,
			num_comments: 2,
			created_at_i: T0 - 3600,
		},
	],
});
const fakeQueue = () => {
	const sent: CollectMessage[] = [];
	const q = {
		sendBatch: async (ms: { body: CollectMessage }[]) =>
			void sent.push(...ms.map((m) => m.body)),
		send: async (b: CollectMessage) => void sent.push(b),
	};
	return { q: q as unknown as Queue<CollectMessage>, sent };
};

beforeEach(() => clearDb(testEnv().DB));

it("enqueues one message per source", async () => {
	const { q, sent } = fakeQueue();
	expect(await enqueueCollect(testEnv({ COLLECT_QUEUE: q }), 100)).toBe(
		SOURCES.length,
	);
	expect(sent).toHaveLength(SOURCES.length);
	expect(sent[0]).toEqual({ runId: 100, sourceId: SOURCES[0]?.id });
});

it("stores items and a success row", async () => {
	const env = testEnv();
	await handleCollectMessage(
		{ runId: 100, sourceId: "hn" },
		1,
		env,
		{ fetch: fakeFetch(() => new Response(HN)) },
		T0,
	);
	expect(
		await env.DB.prepare("SELECT title, last_run_id FROM items")
			.all()
			.then((r) => r.results),
	).toEqual([{ title: "one", last_run_id: 100 }]);
	expect(
		await env.DB.prepare(
			"SELECT ok, item_count, attempt, error FROM source_runs",
		).first(),
	).toEqual({ ok: 1, item_count: 1, attempt: 1, error: null });
});

it("records a failure row and rethrows", async () => {
	const env = testEnv();
	const run = handleCollectMessage(
		{ runId: 100, sourceId: "hn" },
		2,
		env,
		{ fetch: fakeFetch(() => new Response("x", { status: 500 })) },
		T0,
	);
	await expect(run).rejects.toThrow("HTTP 500");
	expect(
		await env.DB.prepare("SELECT ok, attempt, error FROM source_runs").first(),
	).toEqual({ ok: 0, attempt: 2, error: "HTTP 500" });
});

it("acks unknown sources and retries failures with a delay", async () => {
	const msg = (id: string, sourceId: string) => ({
		id,
		timestamp: new Date(T0 * 1000),
		attempts: 1,
		body: { runId: 100, sourceId },
	});
	const ctx = createExecutionContext();
	const batch = createMessageBatch<CollectMessage>("it-pulse-collect", [
		msg("m1", "nope"),
		msg("m2", "hn"),
	]);
	const retry = vi.spyOn(batch.messages[1] as Message, "retry");
	await worker.queue?.(batch, testEnv(), ctx);
	const result = await getQueueResult(batch, ctx);
	expect(result.explicitAcks).toEqual(["m1"]);
	expect(result.retryMessages).toEqual([{ msgId: "m2" }]);
	expect(retry).toHaveBeenCalledWith({ delaySeconds: 30 });
});

it("the collect cron enqueues with the scheduled time as run id", async () => {
	const { q, sent } = fakeQueue();
	const at = Date.UTC(2026, 11, 7, 23, 50);
	const ctx = createExecutionContext();
	await worker.scheduled?.(
		createScheduledController({ scheduledTime: at, cron: "50 23,5 * * *" }),
		testEnv({ COLLECT_QUEUE: q }),
		ctx,
	);
	await waitOnExecutionContext(ctx);
	expect(sent[0]?.runId).toBe(at / 1000);
	expect(vi.mocked(fetch)).not.toHaveBeenCalled();
});
