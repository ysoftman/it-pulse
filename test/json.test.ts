import { expect, it } from "vitest";
import { parseDevto, parseHn, parseLobsters } from "../src/collect/json";

it("parses the Hacker News front page", () => {
	const json = JSON.stringify({
		hits: [
			{
				objectID: "50783703",
				title: "LLM UI smells",
				url: "https://gist.github.com/x/y",
				points: 120,
				num_comments: 45,
				created_at_i: 1796680000,
			},
			{
				objectID: "50783704",
				title: "Ask HN: Something?",
				url: null,
				points: 10,
				num_comments: 3,
				created_at_i: 1796681000,
			},
			{ objectID: "1", title: null, points: 1 },
			{
				objectID: "2",
				title: "Odd numbers",
				url: "https://x.example",
				points: "12",
				num_comments: null,
				created_at_i: "abc",
			},
		],
	});
	expect(parseHn(json)).toEqual([
		{
			externalId: "50783703",
			url: "https://gist.github.com/x/y",
			title: "LLM UI smells",
			score: 120,
			comments: 45,
			publishedAt: 1796680000,
		},
		{
			externalId: "50783704",
			url: "https://news.ycombinator.com/item?id=50783704",
			title: "Ask HN: Something?",
			score: 10,
			comments: 3,
			publishedAt: 1796681000,
		},
		{
			externalId: "2",
			url: "https://x.example",
			title: "Odd numbers",
			score: 12,
		},
	]);
});

it("parses Lobsters and falls back to the comments URL", () => {
	const json = JSON.stringify([
		{
			short_id: "cljmxt",
			created_at: "2026-12-06T15:35:36.618-06:00",
			title: "The Last Human Release of SQLite",
			url: "https://hackernoon.com/x",
			score: 49,
			comment_count: 16,
			comments_url: "https://lobste.rs/s/cljmxt/last",
		},
		{
			short_id: "abc123",
			created_at: "2026-12-06T12:00:00.000-06:00",
			title: "Text post",
			url: "",
			score: 5,
			comment_count: 1,
			comments_url: "https://lobste.rs/s/abc123/text",
		},
	]);
	const items = parseLobsters(json);
	expect(items[0]).toEqual({
		externalId: "cljmxt",
		url: "https://hackernoon.com/x",
		title: "The Last Human Release of SQLite",
		score: 49,
		comments: 16,
		publishedAt: 1796592936,
	});
	expect(items[1]?.url).toBe("https://lobste.rs/s/abc123/text");
});

it("parses dev.to", () => {
	const json = JSON.stringify([
		{
			id: 5198098,
			title: "DEV Wrapped 2026",
			description: "A recap",
			url: "https://dev.to/a/b",
			positive_reactions_count: 210,
			comments_count: 34,
			published_at: "2026-12-06T10:00:00Z",
		},
	]);
	expect(parseDevto(json)).toEqual([
		{
			externalId: "5198098",
			url: "https://dev.to/a/b",
			title: "DEV Wrapped 2026",
			description: "A recap",
			score: 210,
			comments: 34,
			publishedAt: 1796551200,
		},
	]);
});

it("throws when the top-level shape is wrong", () => {
	expect(() => parseHn("{}")).toThrow();
	expect(() => parseLobsters("{}")).toThrow();
	expect(() => parseDevto("<html>")).toThrow();
});
