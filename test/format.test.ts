import { expect, it } from "vitest";
import { compact, compactKo, formatSourceRef } from "../src/format";
import type { SourceRef } from "../src/types";

const ref = (over: Partial<SourceRef>): SourceRef => ({
	sourceId: "s",
	name: "S",
	signal: "none",
	url: "https://s.example",
	score: null,
	comments: null,
	rank: null,
	...over,
});

it("shortens numbers", () => {
	expect([87, 1234, 12000, 1500000].map(compact)).toEqual([
		"87",
		"1.2k",
		"12k",
		"1.5M",
	]);
	expect([9998, 123456, 1213370, 250000000].map(compactKo)).toEqual([
		"9,998",
		"12만",
		"121만",
		"2.5억",
	]);
});

it("describes a source by its signal", () => {
	expect(
		formatSourceRef(
			ref({ name: "Hacker News", signal: "scored", score: 480, comments: 210 }),
		),
	).toBe("Hacker News 480점 · 댓글 210");
	expect(
		formatSourceRef(
			ref({ name: "GeekNews", signal: "scored", score: 15, comments: null }),
		),
	).toBe("GeekNews 15점");
	expect(
		formatSourceRef(
			ref({ name: "GitHub Trending", signal: "rank", rank: 2, score: 1234 }),
		),
	).toBe("GitHub Trending 2위 · 오늘 ★1.2k");
	expect(
		formatSourceRef(ref({ name: "Fireship", signal: "views", score: 1213370 })),
	).toBe("Fireship 조회 121만 회");
	expect(formatSourceRef(ref({ name: "TechCrunch" }))).toBe("TechCrunch");
});
