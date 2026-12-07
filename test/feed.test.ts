import { expect, it } from "vitest";
import { parseFeed } from "../src/collect/feed";

const RSS = `<rss><channel><title>Site</title><link>https://site.example</link>
<item><title><![CDATA[First &amp; Best]]></title><link>https://site.example/a?utm_source=rss</link><guid isPermaLink="false">id-a</guid><pubDate>Tue, 08 Dec 2026 00:00:00 GMT</pubDate><description><![CDATA[<p>Hello <b>world</b></p>]]></description></item>
<item><title>Second &lt;tag&gt;</title><link>https://site.example/b</link><pubDate>Mon, 07 Dec 2026 12:00:00 +0900</pubDate></item>
<item><title>No link</title></item>
<item><title>Bad date</title><link>https://site.example/c</link><pubDate>soon</pubDate></item>
</channel></rss>`;

const ATOM = `<feed xmlns="http://www.w3.org/2005/Atom"><title>Feed</title><link rel="self" href="https://x.example/feed"/><id>feed-id</id>
<entry><id>tag:x.example,2026:1</id><link rel="alternate" type="text/html" href="https://x.example/1"/><title>Entry one</title><published>2026-12-08T09:00:00+09:00</published><updated>2026-12-09T09:00:00+09:00</updated><content type="html">&lt;p&gt;Body text&lt;/p&gt;</content></entry>
</feed>`;

const YOUTUBE = `<feed><entry><id>yt:video:jB7dhzsucMs</id><yt:videoId>jB7dhzsucMs</yt:videoId><title>Video title</title><link rel="alternate" href="https://www.youtube.com/watch?v=jB7dhzsucMs"/><published>2026-12-07T00:00:00+00:00</published><media:group><media:description>Line one
Line two</media:description><media:community><media:starRating count="15864" average="5.00" min="1" max="5"/><media:statistics views="1213370"/></media:community></media:group></entry></feed>`;

it("parses RSS items and skips ones without a link", () => {
	expect(parseFeed(RSS, 30)).toEqual([
		{
			externalId: "id-a",
			url: "https://site.example/a?utm_source=rss",
			title: "First & Best",
			description: "Hello world",
			publishedAt: 1796688000,
		},
		{
			externalId: "https://site.example/b",
			url: "https://site.example/b",
			title: "Second <tag>",
			publishedAt: 1796612400,
		},
		{
			externalId: "https://site.example/c",
			url: "https://site.example/c",
			title: "Bad date",
		},
	]);
});

it("parses Atom entries, not feed-level tags", () => {
	expect(parseFeed(ATOM, 30)).toEqual([
		{
			externalId: "tag:x.example,2026:1",
			url: "https://x.example/1",
			title: "Entry one",
			description: "Body text",
			publishedAt: 1796688000,
		},
	]);
});

it("reads YouTube ids and view counts", () => {
	expect(parseFeed(YOUTUBE, 30)).toEqual([
		{
			externalId: "jB7dhzsucMs",
			url: "https://www.youtube.com/watch?v=jB7dhzsucMs",
			title: "Video title",
			description: "Line one Line two",
			publishedAt: 1796601600,
			score: 1213370,
		},
	]);
});

it("honours the limit", () => {
	expect(parseFeed(RSS, 1)).toHaveLength(1);
});

it("ignores an item cut off by the byte cap", () => {
	const cut = RSS.slice(0, RSS.indexOf("Second"));
	expect(parseFeed(cut, 30)).toHaveLength(1);
	expect(parseFeed("", 30)).toEqual([]);
});
