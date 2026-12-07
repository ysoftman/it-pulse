import { expect, it } from "vitest";
import { storyKey } from "../src/rank/storyKey";

it("normalizes ordinary URLs", () => {
	expect(storyKey("https://www.Example.com/Post/?utm_source=x&id=3#top")).toBe(
		"example.com/Post?id=3",
	);
	expect(storyKey("http://example.com/a/")).toBe("example.com/a");
	expect(storyKey("https://example.com/a")).toBe("example.com/a");
	expect(storyKey("https://example.com/?ref=hn&fbclid=1&gclid=2")).toBe(
		"example.com",
	);
	expect(storyKey("https://example.com/p?b=2&a=1")).toBe(
		"example.com/p?a=1&b=2",
	);
});

it("uses repo and video identities", () => {
	expect(storyKey("https://github.com/Oven-sh/Bun")).toBe("github:oven-sh/bun");
	expect(storyKey("https://github.com/oven-sh/bun/")).toBe(
		"github:oven-sh/bun",
	);
	expect(storyKey("https://github.com/oven-sh/bun/issues/1")).toBe(
		"github.com/oven-sh/bun/issues/1",
	);
	expect(storyKey("https://www.youtube.com/watch?v=jB7dhzsucMs&t=10")).toBe(
		"youtube:jB7dhzsucMs",
	);
	expect(storyKey("https://youtu.be/jB7dhzsucMs")).toBe("youtube:jB7dhzsucMs");
	expect(storyKey("https://www.youtube.com/shorts/jB7dhzsucMs")).toBe(
		"youtube:jB7dhzsucMs",
	);
});

it("returns unparsable input as is", () => {
	expect(storyKey(" not a url ")).toBe("not a url");
});
