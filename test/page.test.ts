import { createExecutionContext } from "cloudflare:test";
import { expect, it } from "vitest";
import * as db from "../src/db";
import { makeDeps } from "../src/deps";
import type { DigestView } from "../src/types";
import { parseSlackNotice, renderPage } from "../src/web/page";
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
const slack = { count: 3, max: 10, notice: null };
const deployedAt = null;

it("renders the digest in rank order with escaped text", () => {
	const html = renderPage({
		digest,
		recent: [
			{ id: 3, slot: T0 },
			{ id: 2, slot: T0 - 18 * H },
		],
		status,
		slack,
		deployedAt,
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
	expect(html).toContain('<span class="id">01</span>');
	expect(html).toContain('<span class="id">02</span>');
	expect(html).toContain("<span>2026년 12월 8일 화요일 오전 9시 회차</span>");
	expect(html).toContain("회차</span><span>소스 45개 중 43개 수집 성공</span>");
});

it("inlines the newsletter stylesheet", () => {
	const html = renderPage({
		digest: null,
		recent: [],
		status,
		slack,
		deployedAt,
	});
	expect(html).toContain("--accent: #c2410c");
	expect(html).toContain("prefers-color-scheme: dark");
	expect(html).not.toContain("artifact-design");
});

function cssRule(html: string, selector: string): string {
	const start = html.indexOf(`\n${selector} {`);
	if (start < 0) throw new Error(`no rule for ${selector}`);
	return html.slice(start, html.indexOf("}", start));
}

it("keeps the webhook input at 16px so phones do not zoom on focus", () => {
	const html = renderPage({
		digest: null,
		recent: [],
		status,
		slack,
		deployedAt,
	});
	expect(cssRule(html, ".input")).toContain("font-size: 16px");
});

it("gives the webhook input a visible edge and placeholder", () => {
	const html = renderPage({
		digest: null,
		recent: [],
		status,
		slack,
		deployedAt,
	});
	expect(html).toContain("--edge: #958c80");
	expect(html).toContain("--edge: #6b645a");
	expect(cssRule(html, ".input")).toContain("border: 1px solid var(--edge)");
	expect(cssRule(html, ".input::placeholder")).toContain("color: var(--faint)");
});

it("shows the deploy time small at the bottom", () => {
	const html = renderPage({
		digest: null,
		recent: [],
		status,
		slack,
		deployedAt: T0 + 6 * H + 30 * 60,
	});
	expect(html).toContain(
		'<footer class="page-foot">Deployed 2026-12-08 15:30 KST</footer>\n</main>',
	);
	expect(cssRule(html, ".page-foot")).toContain("font-size: 12px");
	expect(
		renderPage({ digest: null, recent: [], status, slack, deployedAt }),
	).not.toContain('page-foot"');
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
	const html = renderPage({
		digest: bad,
		recent: [],
		status,
		slack,
		deployedAt,
	});
	expect(html).not.toContain('href="javascript');
	expect(html).toContain("Evil");
});

it("renders an empty state", () => {
	expect(
		renderPage({ digest: null, recent: [], status, slack, deployedAt }),
	).toContain("아직 회차가 없습니다");
	expect(
		renderPage({
			digest: { ...digest, status: "empty", items: [] },
			recent: [],
			status,
			slack,
			deployedAt,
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
	const deployed = await handleRequest(
		new Request("https://it-pulse.test/"),
		testEnv({
			CF_VERSION_METADATA: {
				id: "v1",
				tag: "",
				timestamp: "2026-12-08T06:30:00.000Z",
			},
		}),
		createExecutionContext(),
		makeDeps(env),
	);
	expect(await deployed.text()).toContain("Deployed 2026-12-08 15:30 KST");
	const noVersion = await handleRequest(
		new Request("https://it-pulse.test/"),
		testEnv({ CF_VERSION_METADATA: { id: "", tag: "", timestamp: "" } }),
		createExecutionContext(),
		makeDeps(env),
	);
	expect(await noVersion.text()).not.toContain('class="page-foot"');
	const head = await get("/", "HEAD");
	expect(head.status).toBe(200);
	expect(head.headers.get("content-type")).toBe("text/html; charset=utf-8");
	expect(await head.text()).toBe("");
});

it("shows the icon next to the title and links it for Slack", () => {
	const html = renderPage({
		digest: null,
		recent: [],
		status,
		slack,
		deployedAt,
	});
	expect(html).toContain('<h1 class="brand"><img src="/icon-128.png"');
	expect(html).toContain(
		'<link rel="icon" type="image/png" href="/icon-128.png" />',
	);
	expect(html).toContain('href="/icon.png" download="it-pulse-icon.png"');
	expect(html).not.toContain("슬랙으로 받기");
});

it("shows the channel count, the webhook guide and the form", () => {
	const html = renderPage({
		digest: null,
		recent: [],
		status,
		slack,
		deployedAt,
	});
	expect(html).toContain('<section id="slack">');
	expect(html).toContain("<strong>3/10</strong>곳이 등록되어 있습니다");
	expect(html).toContain("하루 두 번(09:00, 15:00 KST)");
	expect(html).toContain("<strong>Incoming Webhooks</strong>");
	expect(html).toContain('<form class="bar" method="post" action="/slack">');
	expect(html).toContain('name="action" value="subscribe">등록</button>');
	expect(html).not.toContain('class="callout');
});

it("disables only the register button when every slot is taken", () => {
	const html = renderPage({
		digest: null,
		recent: [],
		status,
		slack: { count: 10, max: 10, notice: null },
		deployedAt,
	});
	expect(html).toContain("<strong>10/10</strong>");
	expect(html).toContain('value="subscribe" disabled>등록');
	expect(html).toContain(
		'class="btn ghost" type="submit" name="action" value="unsubscribe">해지',
	);
	expect(html).toContain("지금은 자리가 다 찼습니다");
});

it("shows the result of the last form post", () => {
	const html = renderPage({
		digest: null,
		recent: [],
		status,
		slack: { count: 4, max: 10, notice: "added" },
		deployedAt,
	});
	expect(html).toContain('<div class="callout ok" role="status">등록했습니다.');
	expect(parseSlackNotice("removed")).toBe("removed");
	expect(parseSlackNotice("<script>")).toBeNull();
	expect(parseSlackNotice("toString")).toBeNull();
	expect(parseSlackNotice(null)).toBeNull();
});
