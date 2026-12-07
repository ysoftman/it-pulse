import { expect, it } from "vitest";
import { collectSource, isNotableRelease } from "../src/collect/collect";
import { readCapped } from "../src/collect/read";
import { fakeFetch, src } from "./helpers";

const item = (title: string, link: string) =>
	`<item><title>${title}</title><link>${link}</link></item>`;
const rss = (items: string[]) =>
	`<rss><channel>${items.join("")}</channel></rss>`;
const many = (n: number) =>
	rss(
		Array.from({ length: n }, (_, i) =>
			item(`t${i}`, `https://s.example/${i}`),
		),
	);

it("sends the generic user agent and caps items at 30", async () => {
	const f = fakeFetch(() => new Response(many(40)));
	const items = await collectSource(src(), { fetch: f });
	expect(items).toHaveLength(30);
	expect(f.calls[0]?.headers.get("user-agent")).toBe("it-pulse/0.1");
});

it("fails on HTTP errors", async () => {
	const f = fakeFetch(() => new Response("no", { status: 403 }));
	await expect(collectSource(src(), { fetch: f })).rejects.toThrow("HTTP 403");
});

it("treats a 200 response without items as a failure", async () => {
	const f = fakeFetch(
		() => new Response("<html><body>Access denied</body></html>"),
	);
	await expect(collectSource(src(), { fetch: f })).rejects.toThrow("no items");
});

it("drops non-http links and cleans long titles", async () => {
	const long = `${"word ".repeat(100)}\n\tend`;
	const f = fakeFetch(
		() =>
			new Response(
				rss([
					item("bad", "javascript:alert(1)"),
					item(long, "https://s.example/ok"),
				]),
			),
	);
	const items = await collectSource(src(), { fetch: f });
	expect(items).toHaveLength(1);
	expect(items[0]?.url).toBe("https://s.example/ok");
	expect(items[0]?.title.length).toBeLessThanOrEqual(300);
	expect(items[0]?.title).not.toMatch(/[\n\t]/);
});

it("does not decode or strip plain-text titles a second time", async () => {
	const f = fakeFetch(
		() =>
			new Response(
				rss([item("Why Vec&lt;T&gt; is fast", "https://s.example/v")]),
			),
	);
	const items = await collectSource(src(), { fetch: f });
	expect(items[0]?.title).toBe("Why Vec<T> is fast");
});

it("keeps only notable releases and prefixes the project name", async () => {
	const entry = (tag: string) =>
		`<entry><id>${tag}</id><link rel="alternate" href="https://github.com/kubernetes/kubernetes/releases/tag/${tag}"/><title>${tag}</title><updated>2026-12-07T00:00:00Z</updated></entry>`;
	const atom = `<feed>${["v1.39.0-alpha.0", "v1.38.0-rc.0", "v1.37.3", "v1.37.0"].map(entry).join("")}</feed>`;
	const f = fakeFetch(() => new Response(atom));
	const items = await collectSource(
		src({ name: "Kubernetes", parser: "releases" }),
		{ fetch: f },
	);
	expect(items.map((i) => i.title)).toEqual(["Kubernetes v1.37.0"]);
});

it("returns no error when every release is filtered out", async () => {
	const atom = `<feed><entry><id>a</id><link rel="alternate" href="https://github.com/o/r/releases/tag/v1.0.1"/><title>v1.0.1</title></entry></feed>`;
	const f = fakeFetch(() => new Response(atom));
	expect(
		await collectSource(src({ parser: "releases" }), { fetch: f }),
	).toEqual([]);
});

it("recognises notable release tags", () => {
	for (const t of ["v1.32.0", "bun-v1.2.0", "v19.0", "1.95.0"])
		expect(isNotableRelease(t)).toBe(true);
	for (const t of ["v1.32.1", "v2.0.0-rc.1", "v1.39.0-alpha.0", "nightly"])
		expect(isNotableRelease(t)).toBe(false);
});

it("stops reading at the byte cap", async () => {
	expect(await readCapped(new Response("x".repeat(500)), 100)).toHaveLength(
		100,
	);
	const ko = await readCapped(new Response("가".repeat(100)), 100);
	expect(ko.startsWith("가".repeat(33))).toBe(true);
	expect(ko.length).toBeLessThanOrEqual(34);
});
