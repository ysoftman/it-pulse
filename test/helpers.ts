import { env } from "cloudflare:workers";
import type { Env } from "../src/env";
import type { Candidate, Source } from "../src/types";

export const T0 = 1796688000; // 2026-12-08 09:00 KST
export const H = 3600;

/** 테스트에서는 AI를 기본으로 끈다. 켜 두면 실제 Workers AI를 부르려 한다. */
export function testEnv(over: Partial<Env> = {}): Env {
	return { ...(env as unknown as Env), AI_ENABLED: "false", ...over };
}

export function src(over: Partial<Source> = {}): Source {
	return {
		id: "s",
		name: "S",
		parser: "feed",
		category: "media",
		signal: "none",
		weight: 1,
		url: "https://s.example/feed",
		...over,
	};
}

export function cand(over: Partial<Candidate> = {}): Candidate {
	return {
		sourceId: "s",
		externalId: "e",
		url: "https://e.example/a",
		storyKey: "e.example/a",
		title: "t",
		description: null,
		publishedAt: T0 - 2 * H,
		score: null,
		comments: null,
		rank: null,
		firstSeenAt: T0 - 2 * H,
		sent: false,
		...over,
	};
}

export function fakeFetch(
	handler: (req: Request) => Response | Promise<Response>,
): typeof fetch & { calls: Request[] } {
	const calls: Request[] = [];
	const f = async (input: RequestInfo | URL, init?: RequestInit) => {
		const req = new Request(input, init);
		calls.push(req);
		return handler(req);
	};
	return Object.assign(f, { calls }) as typeof fetch & { calls: Request[] };
}

export async function clearDb(db: D1Database): Promise<void> {
	await db.batch(
		["items", "source_runs", "digests", "digest_items", "sent_keys"].map((t) =>
			db.prepare(`DELETE FROM ${t}`),
		),
	);
}
