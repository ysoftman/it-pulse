import { type Labeler, makeLabeler } from "./ai/label";
import type { Env } from "./env";

export interface Deps {
	fetch: typeof fetch;
	labeler?: Labeler;
}

export function makeDeps(env: Env, model?: string): Deps {
	const deps: Deps = { fetch: (input, init) => fetch(input, init) };
	if (env.AI_ENABLED !== "false") {
		deps.labeler = makeLabeler(env.AI, model ?? env.AI_MODEL);
	}
	return deps;
}
