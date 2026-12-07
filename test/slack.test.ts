import { beforeEach, expect, it, vi } from "vitest";
import * as db from "../src/db";
import { makeDeps } from "../src/deps";
import { runDigest } from "../src/digest";
import {
	escapeSlack,
	formatSlack,
	isSlackWebhook,
	sendSlack,
	welcomeMessage,
} from "../src/slack";
import type { DigestView } from "../src/types";
import {
	clearDb,
	fakeFetch,
	HOOK_A,
	HOOK_B,
	HOOK_C,
	T0,
	testEnv,
} from "./helpers";

const digest: DigestView = {
	id: 1,
	slot: T0,
	status: "done",
	aiUsed: true,
	slackStatus: "skipped",
	items: [
		{
			rank: 1,
			title: "A <b> & C",
			url: "https://a.example/1",
			summary: "요약 하나",
			score: 1,
			sources: [
				{
					sourceId: "hn",
					name: "Hacker News",
					signal: "scored",
					url: "https://a.example/1",
					score: 480,
					comments: 210,
					rank: null,
				},
				{
					sourceId: "geeknews",
					name: "GeekNews",
					signal: "scored",
					url: "https://a.example/1",
					score: 15,
					comments: 8,
					rank: null,
				},
			],
		},
		{
			rank: 2,
			title: "o/r1",
			url: "https://github.com/o/r1",
			summary: null,
			score: 0.9,
			sources: [
				{
					sourceId: "github-trending",
					name: "GitHub Trending",
					signal: "rank",
					url: "https://github.com/o/r1",
					score: 1234,
					comments: null,
					rank: 2,
				},
			],
		},
	],
};

function withUrl(url: string, title = "T"): DigestView {
	const [first] = digest.items;
	if (!first) throw new Error("fixture");
	return { ...digest, items: [{ ...first, title, url, summary: null }] };
}

it("escapes Slack control characters", () => {
	expect(escapeSlack("A <b> & C")).toBe("A &lt;b&gt; &amp; C");
	expect(escapeSlack("&lt;")).toBe("&amp;lt;");
});

it("formats the message", () => {
	expect(formatSlack(digest, "https://it-pulse.example.workers.dev").text).toBe(
		[
			"*IT 소식 · 12/8 (화) 09:00*",
			"1. <https://a.example/1|A &lt;b&gt; &amp; C> — 요약 하나",
			"    Hacker News 480점 · 댓글 210, GeekNews 15점 · 댓글 8",
			"2. <https://github.com/o/r1|o/r1>",
			"    GitHub Trending 2위 · 오늘 ★1.2k",
			"전체 보기: https://it-pulse.example.workers.dev",
		].join("\n"),
	);
	expect(formatSlack(digest).text).not.toContain("전체 보기");
});

it("escapes summaries and source descriptions", () => {
	const [first] = digest.items;
	if (!first) throw new Error("fixture");
	const text = formatSlack({
		...digest,
		items: [
			{
				...first,
				summary: "<!channel> & more",
				sources: [{ ...(first.sources[0] as never), name: "A<B>" }],
			},
		],
	}).text;
	expect(text).toContain("— &lt;!channel&gt; &amp; more");
	expect(text).toContain("A&lt;B&gt; 480점");
});

it("does not link non-http URLs", () => {
	const text = formatSlack(withUrl("javascript:alert(1)", "x <y>")).text;
	expect(text).toContain("1. x &lt;y&gt;");
	expect(text).not.toContain("javascript:");
	expect(text).not.toContain("<javascript");
	expect(formatSlack(withUrl("not a url")).text).toContain("1. T");
});

it("keeps the link syntax intact for URLs with |, <, > and &", () => {
	const text = formatSlack(withUrl("https://a.example/p?x=1|2&y=<z>")).text;
	expect(text).toContain("<https://a.example/p?x=1%7C2&amp;y=&lt;z&gt;|T>");
});

it("posts JSON and reports failure without throwing", async () => {
	const ok = fakeFetch(() => new Response("ok"));
	expect(
		await sendSlack("https://hooks.slack.example/x", { text: "hi" }, ok),
	).toBe("sent");
	expect(ok.calls[0]?.method).toBe("POST");
	expect(await ok.calls[0]?.json()).toEqual({ text: "hi" });
	const status = (s: number) =>
		sendSlack(
			"https://hooks.slack.example/x",
			{ text: "hi" },
			fakeFetch(() => new Response("no", { status: s })),
		);
	expect(await status(500)).toBe("failed");
	expect(await status(400)).toBe("failed");
	expect(await status(403)).toBe("gone");
	expect(await status(404)).toBe("gone");
	expect(await status(410)).toBe("gone");
	expect(
		await sendSlack(
			"https://hooks.slack.example/x",
			{ text: "hi" },
			fakeFetch(() => {
				throw new Error("down");
			}),
		),
	).toBe("failed");
	expect(await sendSlack("not a url", { text: "hi" }, ok)).toBe("failed");
});

it("accepts only Slack incoming webhook URLs", () => {
	expect(isSlackWebhook(HOOK_A)).toBe(true);
	for (const bad of [
		"",
		"http://hooks.slack.com/services/T1/B1/abc",
		"https://hooks.slack.com.evil.example/services/T1/B1/abc",
		"https://evil.example/?https://hooks.slack.com/services/T1/B1/abc",
		"https://hooks.slack.com/triggers/T1/123/abc",
		"https://hooks.slack.com/services/T1/B1/abc?x=1",
		"https://hooks.slack.com/services/T1/B1/",
		`https://hooks.slack.com/services/T1/B1/${"a".repeat(200)}`,
	]) {
		expect(isSlackWebhook(bad), bad).toBe(false);
	}
});

it("writes a welcome message with the schedule and an unsubscribe link", () => {
	expect(welcomeMessage("https://it-pulse.example.workers.dev").text).toBe(
		[
			"*it-pulse 구독을 시작했습니다*",
			"하루 두 번(09:00, 15:00 KST) 뽑힌 IT 소식 5개를 이 채널로 보냅니다.",
			"해지: https://it-pulse.example.workers.dev#slack",
		].join("\n"),
	);
});

async function seed(env: ReturnType<typeof testEnv>) {
	await clearDb(env.DB);
	await db.upsertItems(
		env.DB,
		"hn",
		T0 - 600,
		[
			{
				externalId: "h1",
				url: "https://a.example/1",
				title: "one",
				score: 10,
				comments: 0,
				publishedAt: T0 - 3600,
			},
		],
		T0 - 600,
	);
	await db.recordSourceRun(env.DB, {
		runId: T0 - 600,
		sourceId: "hn",
		attempt: 1,
		ok: true,
		itemCount: 1,
		error: null,
		durationMs: 1,
		createdAt: T0 - 600,
	});
}
const noAi = { AI_ENABLED: "false" };

beforeEach(() => seed(testEnv()));

it("sends once per slot when a webhook is set", async () => {
	const env = testEnv({
		...noAi,
		SLACK_WEBHOOK_URL: "https://hooks.slack.example/x",
		PUBLIC_URL: "https://it-pulse.example.workers.dev",
	});
	const f = fakeFetch(() => new Response("ok"));
	const first = await runDigest(env, T0, T0, { ...makeDeps(env), fetch: f });
	const again = await runDigest(env, T0, T0 + 60, {
		...makeDeps(env),
		fetch: f,
	});
	expect(f.calls).toHaveLength(1);
	expect(f.calls[0]?.url).toBe("https://hooks.slack.example/x");
	expect(first.digest.items).toHaveLength(1);
	expect(first.digest.slackStatus).toBe("sent");
	expect(again.created).toBe(false);
	expect(again.digest.slackStatus).toBe("sent");
	const body = (await f.calls[0]?.json()) as { text: string };
	expect(body.text).toContain("one");
});

it("also sends to registered channels and frees the slots of deleted webhooks", async () => {
	vi.spyOn(console, "error").mockImplementation(() => {});
	const env = testEnv({ ...noAi, SLACK_WEBHOOK_URL: HOOK_A });
	// 운영자 웹훅과 같은 주소가 등록돼 있어도 한 번만 보낸다
	for (const hook of [HOOK_A, HOOK_B, HOOK_C]) {
		await db.addSubscriber(env.DB, hook, T0, 10);
	}
	const f = fakeFetch((req) =>
		req.url === HOOK_C
			? new Response("no_service", { status: 404 })
			: new Response("ok"),
	);
	const { digest } = await runDigest(env, T0, T0, {
		...makeDeps(env),
		fetch: f,
	});
	expect(f.calls.map((r) => r.url).sort()).toEqual(
		[HOOK_A, HOOK_B, HOOK_C].sort(),
	);
	expect(digest?.slackStatus).toBe("failed");
	expect(await db.listSubscribers(env.DB)).toEqual([HOOK_A, HOOK_B]);
});

it("sends to registered channels without an operator webhook", async () => {
	const env = testEnv(noAi);
	await db.addSubscriber(env.DB, HOOK_B, T0, 10);
	const f = fakeFetch(() => new Response("ok"));
	const { digest } = await runDigest(env, T0, T0, {
		...makeDeps(env),
		fetch: f,
	});
	expect(f.calls.map((r) => r.url)).toEqual([HOOK_B]);
	expect(digest?.slackStatus).toBe("sent");
});

it("keeps a registered webhook after a temporary failure, and the operator's after any", async () => {
	vi.spyOn(console, "error").mockImplementation(() => {});
	const env = testEnv({ ...noAi, SLACK_WEBHOOK_URL: HOOK_A });
	await db.addSubscriber(env.DB, HOOK_A, T0, 10);
	await db.addSubscriber(env.DB, HOOK_B, T0, 10);
	const f = fakeFetch((req) =>
		req.url === HOOK_A
			? new Response("gone", { status: 410 })
			: new Response("down", { status: 503 }),
	);
	const { digest } = await runDigest(env, T0, T0, {
		...makeDeps(env),
		fetch: f,
	});
	expect(digest?.slackStatus).toBe("failed");
	expect(await db.listSubscribers(env.DB)).toEqual([HOOK_A, HOOK_B]);
});

it("skips without a webhook or without items, and records failures", async () => {
	const f = fakeFetch(() => new Response("no", { status: 500 }));
	const off = testEnv(noAi);
	expect(
		(await runDigest(off, T0, T0, { ...makeDeps(off), fetch: f })).digest
			.slackStatus,
	).toBe("skipped");
	expect(f.calls).toHaveLength(0);

	const on = testEnv({
		...noAi,
		SLACK_WEBHOOK_URL: "https://hooks.slack.example/x",
	});
	await clearDb(on.DB);
	// a fresh run that produced no items is a real, empty result
	await db.recordSourceRun(on.DB, {
		runId: T0 - 600,
		sourceId: "hn",
		attempt: 1,
		ok: true,
		itemCount: 0,
		error: null,
		durationMs: 1,
		createdAt: T0 - 600,
	});
	expect(
		(await runDigest(on, T0, T0, { ...makeDeps(on), fetch: f })).digest,
	).toMatchObject({ status: "empty", slackStatus: "skipped" });
	expect(f.calls).toHaveLength(0);

	await seed(on);
	const failed = await runDigest(on, T0, T0, { ...makeDeps(on), fetch: f });
	expect(failed.digest.slackStatus).toBe("failed");
	expect(f.calls).toHaveLength(1);
	expect(
		(await db.getDigest(on.DB, failed.digest.id, false))?.slackStatus,
	).toBe("failed");
});

/** SQL에 pattern이 들어 있는 prepare만 던지게 하는 DB 대역. */
function failingDb(pattern: RegExp): D1Database {
	const real = testEnv().DB;
	return new Proxy(real, {
		get(target, prop) {
			if (prop === "prepare") {
				return (sql: string) => {
					if (pattern.test(sql)) throw new Error("boom");
					return target.prepare(sql);
				};
			}
			const v = Reflect.get(target, prop);
			return typeof v === "function" ? v.bind(target) : v;
		},
	});
}

const hook = { ...noAi, SLACK_WEBHOOK_URL: "https://hooks.slack.example/x" };

it("returns what the DB holds when recording the Slack status throws", async () => {
	const spy = vi.spyOn(console, "error").mockImplementation(() => {});
	const env = testEnv({
		...hook,
		DB: failingDb(/UPDATE digests SET slack_status/),
	});
	const f = fakeFetch(() => new Response("ok"));
	const { digest, created } = await runDigest(env, T0, T0, {
		...makeDeps(env),
		fetch: f,
	});
	expect(created).toBe(true);
	expect(f.calls).toHaveLength(1);
	const stored = await db.getDigest(testEnv().DB, digest.id, false);
	expect(digest).toEqual(stored);
	expect(digest.slackStatus).toBe("skipped");
	expect(JSON.stringify(spy.mock.calls)).not.toContain("hooks.slack.example");
});

it("still sends and resolves when prune throws", async () => {
	const spy = vi.spyOn(console, "error").mockImplementation(() => {});
	const env = testEnv({ ...hook, DB: failingDb(/^DELETE FROM items/) });
	const f = fakeFetch(() => new Response("ok"));
	const { digest } = await runDigest(env, T0, T0, {
		...makeDeps(env),
		fetch: f,
	});
	expect(f.calls).toHaveLength(1);
	expect(digest.slackStatus).toBe("sent");
	expect(spy).toHaveBeenCalledWith("prune failed");
});
