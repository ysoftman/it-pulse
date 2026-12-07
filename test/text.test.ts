import { expect, it } from "vitest";
import { clip, decodeEntities, escapeHtml, plainText } from "../src/text";

it("decodes entities", () => {
	expect(decodeEntities("&amp;&lt;&gt;&quot;&#39;&apos;&#x41;&#66;")).toBe(
		`&<>"''AB`,
	);
});

it("turns HTML into one clean line", () => {
	expect(plainText("<p>Hello <b>world</b></p>", 300)).toBe("Hello world");
	expect(plainText("&lt;p&gt;Body\n\n text&lt;/p&gt;", 300)).toBe("Body text");
	const long = plainText("a".repeat(400), 300);
	expect(long).toHaveLength(300);
	expect(long.endsWith("…")).toBe(true);
});

it("escapes HTML", () => {
	expect(escapeHtml(`<a href="x">&'`)).toBe(
		"&lt;a href=&quot;x&quot;&gt;&amp;&#39;",
	);
});

it("clips text without touching markup characters", () => {
	expect(clip("  a \n\t b  ", 300)).toBe("a b");
	expect(clip("a".repeat(300), 300)).toHaveLength(300);
	expect(clip("a".repeat(300), 300).endsWith("…")).toBe(false);
	const cut = clip("a".repeat(301), 300);
	expect(cut).toHaveLength(300);
	expect(cut.endsWith("…")).toBe(true);
	expect(clip("Vec<T> &amp; <canvas>", 300)).toBe("Vec<T> &amp; <canvas>");
});
