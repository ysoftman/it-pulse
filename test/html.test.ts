import { expect, it } from "vitest";
import { parseGeekNews, parseGithubTrending } from "../src/collect/html";
import geeknewsReal from "./fixtures/geeknews.html?raw";
import trendingReal from "./fixtures/github-trending.html?raw";

const TRENDING = `<article class="Box-row"><h2 class="h3 lh-condensed"><a href="/Niko1221/Strata" data-x="1"><span>Niko1221 /</span> Strata</a></h2><p class="col-9 color-fg-muted my-1"> Big AI models on any consumer hardware. </p><div><span itemprop="programmingLanguage">C++</span><a href="/Niko1221/Strata/stargazers"> 12,345 </a><span class="d-inline-block float-sm-right"> 1,234 stars today </span></div></article>
<article class="Box-row"><h2 class="h3 lh-condensed"><a href="/bitcoin/bitcoin">bitcoin / bitcoin</a></h2><div><span class="d-inline-block float-sm-right">87 stars today</span></div></article>`;

const GEEKNEWS = `<div class='topic_row' data-topic-state-id='38493'><div class=votenum>1</div><div class=topictitle><a href='topic?id=38493' rel='nofollow' id='tr1' class='topic-title-link'><h2 class='topic-title-heading'>Show GN: 묵란도 프로그램</h2></a> <span class=topicurl>(github.com/x)</span></div><div class='topicdesc'><a href='topic?id=38493' class='c99 breakall'>묵란도를 생성하는 프로그램...</a></div><div class='topicinfo'><span id='tp38493'>15</span> points by <a href='/@u'>u</a> <time class="js-relative-time" datetime="2026-12-07T08:27:24+09:00" data-timestamp="1796599644">7시간전</time> | <a href='topic?id=38493&go=comments' class=u data-topic-comment-count='8'>댓글 8개</a></div></div>
<div class='topic_row' data-topic-state-id='38507'><div class=topictitle><a href='https://x.com/a/status/1' rel='nofollow' class='topic-title-link'><h2 class='topic-title-heading'>모두가 배포하면?</h2></a></div><div class='topicinfo'><span id='tp38507'>10</span> points by <a href='/@neo'>GN⁺</a> <time data-timestamp="1796607002">5시간전</time> | <a href='topic?id=38507&go=comments' class=u data-topic-comment-count='0'>댓글과 토론</a></div></div>`;

it("parses GitHub Trending rows in page order", async () => {
	expect(await parseGithubTrending(new Response(TRENDING))).toEqual([
		{
			externalId: "Niko1221/Strata",
			url: "https://github.com/Niko1221/Strata",
			title: "Niko1221/Strata",
			description: "Big AI models on any consumer hardware.",
			rank: 1,
			score: 1234,
		},
		{
			externalId: "bitcoin/bitcoin",
			url: "https://github.com/bitcoin/bitcoin",
			title: "bitcoin/bitcoin",
			rank: 2,
			score: 87,
		},
	]);
});

it("parses GeekNews topics with points and comments", async () => {
	expect(await parseGeekNews(new Response(GEEKNEWS))).toEqual([
		{
			externalId: "38493",
			url: "https://news.hada.io/topic?id=38493",
			title: "Show GN: 묵란도 프로그램",
			description: "묵란도를 생성하는 프로그램...",
			score: 15,
			comments: 8,
			publishedAt: 1796599644,
		},
		{
			externalId: "38507",
			url: "https://x.com/a/status/1",
			title: "모두가 배포하면?",
			score: 10,
			comments: 0,
			publishedAt: 1796607002,
		},
	]);
});

it("still matches the real pages", async () => {
	const repos = await parseGithubTrending(new Response(trendingReal));
	expect(repos).toHaveLength(3);
	for (const r of repos) expect(r.externalId).toMatch(/^[^/\s]+\/[^/\s]+$/);
	expect(repos.some((r) => (r.score ?? 0) > 0)).toBe(true);

	const topics = await parseGeekNews(new Response(geeknewsReal));
	expect(topics.length).toBeGreaterThanOrEqual(10);
	for (const t of topics) expect(t.url).toMatch(/^https?:\/\//);
	expect(topics.every((t) => typeof t.score === "number")).toBe(true);
});
