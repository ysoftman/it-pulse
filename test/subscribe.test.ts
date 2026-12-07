import { createExecutionContext } from "cloudflare:test";
import { beforeEach, expect, it } from "vitest";
import * as db from "../src/db";
import { makeDeps } from "../src/deps";
import type { Env } from "../src/env";
import { handleRequest } from "../src/web/router";
import { clearDb, fakeFetch, HOOK_A, HOOK_B, T0, testEnv } from "./helpers";

const env = testEnv();
const slackOk = () => fakeFetch(() => new Response("ok"));

function post(
	fields: Record<string, string>,
	f: typeof fetch = slackOk(),
	e: Env = env,
	headers: Record<string, string> = {},
) {
	const body = new URLSearchParams(fields).toString();
	return handleRequest(
		new Request("https://it-pulse.test/slack", {
			method: "POST",
			headers: {
				"content-type": "application/x-www-form-urlencoded",
				"content-length": String(new TextEncoder().encode(body).length),
				...headers,
			},
			body,
		}),
		e,
		createExecutionContext(),
		{ ...makeDeps(e), fetch: f },
	);
}
const subscribe = (webhook: string, f?: typeof fetch, e?: Env) =>
	post({ action: "subscribe", webhook }, f, e);
const unsubscribe = (webhook: string) =>
	post({ action: "unsubscribe", webhook });

function noticeOf(res: Response): string | null {
	expect(res.status).toBe(303);
	const location = res.headers.get("location") ?? "";
	expect(location.endsWith("#slack")).toBe(true);
	return new URL(location, "https://it-pulse.test").searchParams.get("slack");
}

beforeEach(() => clearDb(env.DB));

it("registers a webhook after Slack accepts the welcome message", async () => {
	const f = slackOk();
	expect(noticeOf(await subscribe(`  ${HOOK_A} `, f))).toBe("added");
	expect(await db.listSubscribers(env.DB)).toEqual([HOOK_A]);
	expect(f.calls).toHaveLength(1);
	expect(f.calls[0]?.url).toBe(HOOK_A);
	const body = (await f.calls[0]?.json()) as { text: string };
	const text = body.text;
	expect(text).toContain("구독을 시작했습니다");
	expect(text).toContain("해지: https://it-pulse.ysoftman.workers.dev#slack");

	const page = await handleRequest(
		new Request("https://it-pulse.test/?slack=added"),
		env,
		createExecutionContext(),
		makeDeps(env),
	);
	const html = await page.text();
	expect(html).toContain("<strong>1/10</strong>");
	expect(html).toContain('<div class="callout ok" role="status">등록했습니다.');
	expect(html).not.toContain(HOOK_A);
});

it("links the welcome message to the request origin without PUBLIC_URL", async () => {
	const f = slackOk();
	const bare = testEnv({ PUBLIC_URL: undefined });
	expect(noticeOf(await subscribe(HOOK_A, f, bare))).toBe("added");
	const body = (await f.calls[0]?.json()) as { text: string };
	const text = body.text;
	expect(text).toContain("해지: https://it-pulse.test#slack");
});

it("gives the slot back when Slack rejects the welcome message", async () => {
	const f = fakeFetch(() => new Response("no_service", { status: 404 }));
	expect(noticeOf(await subscribe(HOOK_A, f))).toBe("failed");
	expect(await db.countSubscribers(env.DB)).toBe(0);
});

it("rejects anything but a Slack webhook without sending a request", async () => {
	const f = slackOk();
	for (const webhook of [
		"",
		"https://evil.example/hook",
		"https://hooks.slack.com/services/T1/B1/abc?x=1",
	]) {
		expect(noticeOf(await subscribe(webhook, f))).toBe("invalid");
	}
	expect(noticeOf(await post({ action: "nope", webhook: HOOK_A }, f))).toBe(
		"invalid",
	);
	expect(noticeOf(await post({ webhook: HOOK_A }, f))).toBe("invalid");
	expect(f.calls).toHaveLength(0);
	expect(await db.countSubscribers(env.DB)).toBe(0);
});

it("does not send twice for the same webhook", async () => {
	const f = slackOk();
	expect(noticeOf(await subscribe(HOOK_A, f))).toBe("added");
	expect(noticeOf(await subscribe(HOOK_A, f))).toBe("exists");
	expect(f.calls).toHaveLength(1);
});

it("stops at the maximum number of channels", async () => {
	for (let i = 0; i < 10; i++) {
		await db.addSubscriber(
			env.DB,
			`https://hooks.slack.com/services/T9/B${i}/x${i}`,
			T0,
			10,
		);
	}
	const f = slackOk();
	expect(noticeOf(await subscribe(HOOK_A, f))).toBe("full");
	expect(f.calls).toHaveLength(0);
	expect(await db.countSubscribers(env.DB)).toBe(10);
	expect(await db.addSubscriber(env.DB, HOOK_B, T0, 10)).toBe("full");
});

it("unsubscribes a registered webhook", async () => {
	await db.addSubscriber(env.DB, HOOK_A, T0, 10);
	expect(noticeOf(await unsubscribe(HOOK_A))).toBe("removed");
	expect(noticeOf(await unsubscribe(HOOK_A))).toBe("notfound");
	expect(await db.countSubscribers(env.DB)).toBe(0);
});

it("answers 405 for other methods and refuses bodies without a small length", async () => {
	const get = await handleRequest(
		new Request("https://it-pulse.test/slack"),
		env,
		createExecutionContext(),
		makeDeps(env),
	);
	expect(get.status).toBe(405);
	expect(get.headers.get("allow")).toBe("POST");

	const f = slackOk();
	const big = await post({ action: "subscribe", webhook: HOOK_A }, f, env, {
		"content-length": "4096",
	});
	expect(noticeOf(big)).toBe("invalid");
	const unsized = await handleRequest(
		new Request("https://it-pulse.test/slack", {
			method: "POST",
			headers: { "content-type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams({ action: "subscribe", webhook: HOOK_A }),
		}),
		env,
		createExecutionContext(),
		{ ...makeDeps(env), fetch: f },
	);
	expect(noticeOf(unsized)).toBe("invalid");
	expect(f.calls).toHaveLength(0);
});
