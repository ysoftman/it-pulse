import { env } from "cloudflare:workers";
import type { Env } from "../src/env";
import type { Candidate, Source } from "../src/types";

export const T0 = 1796688000; // 2026-12-08 09:00 KST
export const H = 3600;

/**
 * 테스트에서는 AI를 기본으로 끈다. 켜 두면 실제 Workers AI를 부르려 한다.
 * 슬랙 웹훅도 비운다. 로컬 .dev.vars에 적어 둔 실제 주소가 테스트 환경에 들어오기 때문이다.
 */
export function testEnv(over: Partial<Env> = {}): Env {
	return {
		...(env as unknown as Env),
		AI_ENABLED: "false",
		SLACK_WEBHOOK_URL: undefined,
		...over,
	};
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
		[
			"items",
			"source_runs",
			"digests",
			"digest_items",
			"sent_keys",
			"slack_webhooks",
		].map((t) => db.prepare(`DELETE FROM ${t}`)),
	);
}

/** 형식이 맞는 슬랙 웹훅 주소. 테스트에서는 fakeFetch가 받으니 실제로 보내지 않는다. */
export const HOOK_A = "https://hooks.slack.com/services/T0001/B0001/aaaa";
export const HOOK_B = "https://hooks.slack.com/services/T0001/B0002/bbbb";
export const HOOK_C = "https://hooks.slack.com/services/T0002/B0003/cccc";
