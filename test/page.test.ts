import { createExecutionContext } from "cloudflare:test";
import { expect, it } from "vitest";
import * as db from "../src/db";
import { makeDeps } from "../src/deps";
import type { DigestView } from "../src/types";
import { renderPage } from "../src/web/page";
import { handleRequest } from "../src/web/router";
import { clearDb, H, T0, testEnv } from "./helpers";

const digest: DigestView = {
	id: 3,
	slot: T0,
	status: "done",
	aiUsed: true,
	slackStatus: "skipped",
	items: [
		{
			rank: 1,
			title: `Launch <script>alert(1)</script>`,
			url: "https://a.example/1?x=1&y=2",
			summary: `요약 "하나" <b>`,
			score: 1.1,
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
const status = { total: 45, ok: 43 };

it("renders the digest in rank order with escaped text", () => {
	const html = renderPage({
		digest,
		recent: [
			{ id: 3, slot: T0 },
			{ id: 2, slot: T0 - 18 * H },
		],
		status,
	});
	expect(html.startsWith("<!doctype html>")).toBe(true);
	expect(html).toContain('<html lang="ko">');
	expect(html).toContain("12/8 (화) 09:00");
	expect(html).not.toContain("<script>alert(1)</script>");
	expect(html).toContain("Launch &lt;script&gt;alert(1)&lt;/script&gt;");
	expect(html).toContain("요약 &quot;하나&quot; &lt;b&gt;");
	expect(html).toContain('href="https://a.example/1?x=1&amp;y=2"');
	expect(html).toContain('target="_blank" rel="noopener noreferrer"');
	expect(html).toContain("Hacker News 480점 · 댓글 210");
	expect(html).toContain("GitHub Trending 2위 · 오늘 ★1.2k");
	expect(html.indexOf("Launch")).toBeLessThan(html.indexOf("o/r1"));
	expect(html).toContain('href="/d/2"');
	expect(html).toContain("12/7 (월) 15:00");
	expect(html).toContain("소스 45개 중 43개 수집 성공");
});

it("inlines base.css", () => {
	const html = renderPage({ digest: null, recent: [], status });
	expect(html).toContain("--accent");
	expect(html).toContain(".records {");
	expect(html).toContain("<style>");
});

it("renders only http(s) urls as links", () => {
	const [first] = digest.items;
	const [firstSource] = first?.sources ?? [];
	if (!first || !firstSource) throw new Error("fixture");
	const bad: DigestView = {
		...digest,
		items: [
			{
				...first,
				title: "Evil",
				url: "javascript:alert(1)",
				sources: [{ ...firstSource, url: "javascript:alert(2)" }],
			},
		],
	};
	const html = renderPage({ digest: bad, recent: [], status });
	expect(html).not.toContain('href="javascript');
	expect(html).toContain("Evil");
});

it("renders an empty state", () => {
	expect(renderPage({ digest: null, recent: [], status })).toContain(
		"아직 회차가 없습니다",
	);
	expect(
		renderPage({
			digest: { ...digest, status: "empty", items: [] },
			recent: [],
			status,
		}),
	).toContain("이번 회차에는 새 소식이 없습니다");
});

it("serves the page routes", async () => {
	const env = testEnv();
	await clearDb(env.DB);
	const get = (path: string, method = "GET") =>
		handleRequest(
			new Request(`https://it-pulse.test${path}`, { method }),
			env,
			createExecutionContext(),
			makeDeps(env),
		);
	const home = await get("/");
	expect(home.status).toBe(200);
	expect(home.headers.get("content-type")).toBe("text/html; charset=utf-8");
	expect(await home.text()).toContain("아직 회차가 없습니다");
	const id = await db.saveDigest(env.DB, {
		slot: T0,
		runId: null,
		status: "empty",
		aiUsed: false,
		items: [],
		keys: [],
		debug: [],
		createdAt: T0,
	});
	expect((await get(`/d/${id}`)).status).toBe(200);
	expect((await get("/d/999")).status).toBe(404);
	expect((await get("/d/abc")).status).toBe(404);
	expect((await get("/", "POST")).status).toBe(405);
	expect((await get(`/d/${id}`, "POST")).status).toBe(405);
	const head = await get("/", "HEAD");
	expect(head.status).toBe(200);
	expect(head.headers.get("content-type")).toBe("text/html; charset=utf-8");
	expect(await head.text()).toBe("");
});
