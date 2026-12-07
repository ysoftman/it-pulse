import { recordSourceRun, upsertItems } from "../db";
import type { CollectMessage, Env } from "../env";
import { SOURCES, sourceById } from "../sources";
import { type CollectDeps, collectSource } from "./collect";

const BATCH_SIZE = 100;
const ERROR_MAX_CHARS = 300;

export async function enqueueCollect(env: Env, runId: number): Promise<number> {
	for (let i = 0; i < SOURCES.length; i += BATCH_SIZE) {
		await env.COLLECT_QUEUE.sendBatch(
			SOURCES.slice(i, i + BATCH_SIZE).map((s) => ({
				body: { runId, sourceId: s.id },
			})),
		);
	}
	return SOURCES.length;
}

export async function handleCollectMessage(
	body: CollectMessage,
	attempt: number,
	env: Env,
	deps: CollectDeps,
	now: number,
): Promise<void> {
	const source = sourceById(body.sourceId);
	if (!source) return;
	const started = Date.now();
	try {
		const items = await collectSource(source, deps);
		await upsertItems(env.DB, source.id, body.runId, items, now);
		await recordSourceRun(env.DB, {
			runId: body.runId,
			sourceId: source.id,
			attempt,
			ok: true,
			itemCount: items.length,
			error: null,
			durationMs: Date.now() - started,
			createdAt: now,
		});
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		await recordSourceRun(env.DB, {
			runId: body.runId,
			sourceId: source.id,
			attempt,
			ok: false,
			itemCount: 0,
			error: message.slice(0, ERROR_MAX_CHARS),
			durationMs: Date.now() - started,
			createdAt: now,
		});
		throw err;
	}
}
