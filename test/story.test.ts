import { expect, it } from "vitest";
import { INTERESTS } from "../src/config";
import type { ScoredItem } from "../src/rank/score";
import { groupStories, matchInterest, selectTop } from "../src/rank/story";
import type { Category } from "../src/types";
import { cand, H, src, T0 } from "./helpers";

let n = 0;
function si(
	sourceId: string,
	category: Category,
	itemScore: number,
	over: Parameters<typeof cand>[0] = {},
): ScoredItem {
	n += 1;
	return {
		c: cand({
			sourceId,
			externalId: `e${n}`,
			storyKey: `k${n}`,
			title: `plain ${n}`,
			...over,
		}),
		source: src({ id: sourceId, category }),
		position: itemScore,
		itemScore,
	};
}

it("matches interest keywords on word boundaries", () => {
	for (const t of [
		"Kubernetes 1.40 is out",
		"OpenAI ships agents",
		"새 검색 엔진 공개",
		"An AI for chess",
	])
		expect(matchInterest(t)).toBe(true);
	for (const t of [
		"GitHub Universe recap",
		"Maintaining a train",
		"Making bread at home",
	])
		expect(matchInterest(t)).toBe(false);
});

it("adds half of each other source and the interest bonus", () => {
	const plain = groupStories([
		si("hn", "community", 0.8, { storyKey: "x" }),
		si("tc", "media", 0.3, { storyKey: "x" }),
	]);
	expect(plain).toHaveLength(1);
	expect(plain[0]?.score).toBeCloseTo(0.95, 6);
	expect(plain[0]?.category).toBe("community");
	expect(plain[0]?.keys).toEqual(["x"]);
	const hot = groupStories([
		si("hn", "community", 0.8, { storyKey: "y", title: "Kubernetes 2.0" }),
		si("tc", "media", 0.3, { storyKey: "y" }),
	]);
	expect(hot[0]?.interest).toBe(true);
	expect(hot[0]?.score).toBeCloseTo(1.1, 6);
});

it("counts a source once per story", () => {
	const s = groupStories([
		si("hn", "community", 0.8, { storyKey: "z" }),
		si("hn", "community", 0.6, { storyKey: "z" }),
	]);
	expect(s[0]?.score).toBeCloseTo(0.8, 6);
	expect(s[0]?.items).toHaveLength(1);
});

it("merges stories the caller says are the same and honours an interest override", () => {
	const items = [
		si("hn", "community", 0.8, { storyKey: "a.com/x" }),
		si("tc", "media", 0.4, { storyKey: "b.com/y" }),
		si("tc", "media", 0.2, { storyKey: "c.com/z" }),
	];
	const s = groupStories(items, {
		merges: [["a.com/x", "b.com/y"]],
		interest: (st) => st.keys.includes("c.com/z"),
	});
	expect(s).toHaveLength(2);
	expect(s[0]?.keys.sort()).toEqual(["a.com/x", "b.com/y"]);
	expect(s[0]?.score).toBeCloseTo(1.0, 6);
	expect(s[1]?.score).toBeCloseTo(0.35, 6);
});

it("takes at most two per category and breaks ties by recency", () => {
	const stories = groupStories([
		si("hn", "community", 0.9),
		si("hn2", "community", 0.8),
		si("hn3", "community", 0.7),
		si("hn4", "community", 0.6),
		si("tr", "github", 0.5),
		si("tc", "media", 0.4, { publishedAt: T0 - 5 * H }),
		si("tc2", "media", 0.4, { publishedAt: T0 - H }),
		si("yt", "video", 0.3),
	]);
	const top = selectTop(stories, 5);
	expect(top.map((s) => s.score)).toEqual([0.9, 0.8, 0.5, 0.4, 0.4]);
	expect(top.map((s) => s.category)).toEqual([
		"community",
		"community",
		"github",
		"media",
		"media",
	]);
	expect(top[3]?.latestAt).toBe(T0 - H);
});

it("returns fewer than five when the caps or the candidates run out", () => {
	expect(
		selectTop(
			groupStories([
				si("a", "community", 0.9),
				si("b", "community", 0.8),
				si("c", "community", 0.7),
			]),
		),
	).toHaveLength(2);
	expect(selectTop([])).toEqual([]);
});

it("keeps input order for equal scores and recency, and does not mutate input", () => {
	const items = [
		si("a", "media", 0.5, { storyKey: "p" }),
		si("b", "media", 0.5, { storyKey: "q" }),
		si("c", "media", 0.5, { storyKey: "r" }),
	];
	const s = groupStories(items);
	expect(s.map((x) => x.key)).toEqual(["p", "q", "r"]);
	const copy = [...s];
	selectTop(s, 1, 1);
	expect(s).toEqual(copy);
});

it("handles odd text and empty merges", () => {
	expect(matchInterest("c++ (rust) [x]")).toBe(true);
	expect(matchInterest("c++ (x) [y] $1 a.b")).toBe(false);
	expect(groupStories([], { merges: [["a", "b"], []] })).toEqual([]);
});

it("keeps the same match set as one regex per keyword", () => {
	const esc = (k: string) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const keywords = INTERESTS.flatMap((i) => i.keywords);
	const reference = (text: string) =>
		keywords.some((k) =>
			/[\u0080-\uffff]/.test(k)
				? text.includes(k)
				: new RegExp(`\\b${esc(k)}\\b`, "i").test(text),
		);
	const samples = [
		"Zero-Day found in VS Code",
		"vs code extension",
		"VSCODE",
		"a vector database for k8s",
		"K8S upgrade",
		"airline news",
		"maintain the AIRPORT",
		"ai-powered tools",
		"Gitea and GitHub",
		"supply chain attack",
		"supply-chain attack",
		"zero day",
		"Rusty nails",
		"golang 1.30",
		"검색 엔진과 프레임워크",
		"에이전트",
		"nothing relevant here",
		"",
	];
	for (const t of samples) expect(matchInterest(t), t).toBe(reference(t));
	expect(matchInterest("Zero-Day found")).toBe(true);
	expect(matchInterest("a VS Code tip")).toBe(true);
	expect(matchInterest("kubernetes")).toBe(true);
	expect(matchInterest("airline")).toBe(false);
	expect(matchInterest("zero day")).toBe(false);
});
