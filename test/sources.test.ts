import { expect, it } from "vitest";
import { SOURCES, sourceById } from "../src/sources";

it("has unique ids and sane fields", () => {
	expect(new Set(SOURCES.map((s) => s.id)).size).toBe(SOURCES.length);
	for (const s of SOURCES) {
		expect(s.url.startsWith("https://")).toBe(true);
		expect(s.weight).toBeGreaterThan(0);
		expect(s.weight).toBeLessThanOrEqual(1);
		expect(s.signal === "views").toBe(s.category === "video");
		expect(s.signal === "rank").toBe(s.parser === "github-trending");
		if (["hn", "lobsters", "devto", "geeknews"].includes(s.parser))
			expect(s.signal).toBe("scored");
	}
	expect(SOURCES.length).toBeGreaterThanOrEqual(35);
	expect(SOURCES.length).toBeLessThanOrEqual(50);
});

it("looks sources up by id", () => {
	expect(sourceById("hn")?.name).toBe("Hacker News");
	expect(sourceById("nope")).toBeUndefined();
});
