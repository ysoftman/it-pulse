import { enqueueCollect, handleCollectMessage } from "./collect/pipeline";
import { CONFIG } from "./config";
import { makeDeps } from "./deps";
import { runDigest } from "./digest";
import type { CollectMessage, Env } from "./env";
import { kindOfRun } from "./time";
import { handleRequest } from "./web/router";

export default {
	async fetch(req, env, ctx) {
		return handleRequest(req, env, ctx, makeDeps(env));
	},

	async scheduled(controller, env) {
		if (kindOfRun(controller.scheduledTime) === "collect") {
			await enqueueCollect(env, Math.floor(controller.scheduledTime / 1000));
		} else {
			await runDigest(
				env,
				Math.floor(controller.scheduledTime / 1000),
				Math.floor(Date.now() / 1000),
				makeDeps(env),
			);
		}
	},

	async queue(batch, env) {
		for (const msg of batch.messages) {
			try {
				await handleCollectMessage(
					msg.body,
					msg.attempts,
					env,
					makeDeps(env),
					Math.floor(Date.now() / 1000),
				);
				msg.ack();
			} catch {
				msg.retry({ delaySeconds: CONFIG.retryDelaySeconds });
			}
		}
	},
} satisfies ExportedHandler<Env, CollectMessage>;
