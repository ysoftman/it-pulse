import type { AiLabels } from "./ai/label";
import { CONFIG } from "./config";
import {
	getDigest,
	getDigestBySlot,
	latestRunId,
	listSubscribers,
	loadCandidates,
	prune,
	recentSentTitles,
	removeSubscribers,
	saveDigest,
	setSlackStatus,
} from "./db";
import type { Deps } from "./deps";
import type { Env } from "./env";
import { type ScoredItem, scoreItems } from "./rank/score";
import {
	groupStories,
	matchInterest,
	type Story,
	selectTop,
} from "./rank/story";
import { formatSlack, sendSlack } from "./slack";
import { SOURCES, sourceById } from "./sources";
import type { DebugEntry, DigestItem, DigestView, SourceRef } from "./types";

export interface Built {
	runId: number | null;
	aiUsed: boolean;
	items: DigestItem[];
	keys: string[];
	debug: DebugEntry[];
}

function toItem(story: Story, rank: number): DigestItem {
	const sources: SourceRef[] = story.items.map((it) => ({
		sourceId: it.source.id,
		name: it.source.name,
		signal: it.source.signal,
		url: it.c.url,
		score: it.c.score ?? null,
		comments: it.c.comments ?? null,
		rank: it.c.rank ?? null,
	}));
	return {
		rank,
		title: story.primary.c.title,
		url: story.primary.c.url,
		summary: story.summary,
		score: story.score,
		sources,
	};
}

function toDebug(story: Story): DebugEntry {
	return {
		title: story.primary.c.title,
		score: story.score,
		category: story.category,
		interest: story.interest,
		parts: story.items.map((it) => ({
			sourceId: it.source.id,
			position: it.position,
			itemScore: it.itemScore,
		})),
	};
}

function applyLabels(
	scored: ScoredItem[],
	shortlist: Story[],
	labels: AiLabels,
	interestOf: (text: string) => boolean,
	ignoreAlreadySent: boolean,
): Story[] {
	const merges = labels.groups.map((g) =>
		g.flatMap((i) => shortlist[i]?.keys ?? []),
	);
	const flag = new Map<string, boolean>();
	const dropped = new Set<string>();
	const summary = new Map<string, string>();
	const ordered = [...labels.items].sort((a, b) => a[0] - b[0]);
	for (const [idx, label] of ordered) {
		const keys = shortlist[idx]?.keys ?? [];
		for (const k of keys) {
			flag.set(k, label.interest);
			if (label.alreadySent && !ignoreAlreadySent) dropped.add(k);
			if (label.summary !== null && !summary.has(k))
				summary.set(k, label.summary);
		}
	}
	return groupStories(scored, {
		merges,
		interest: (s) =>
			s.keys.some((k) => flag.has(k))
				? s.keys.some((k) => flag.get(k))
				: interestOf(s.text),
	})
		.filter((s) => !s.keys.some((k) => dropped.has(k)))
		.map((s) => {
			const key = s.keys.find((k) => summary.has(k));
			return {
				...s,
				summary: key === undefined ? null : (summary.get(key) ?? null),
			};
		});
}

/** 읽기만 한다. D1에 아무것도 쓰지 않는다. */
export async function buildDigest(
	env: Env,
	now: number,
	deps: Deps,
	minRunId?: number,
): Promise<Built> {
	const runId = await latestRunId(env.DB);
	if (runId === null || (minRunId !== undefined && runId < minRunId)) {
		return { runId: null, aiUsed: false, items: [], keys: [], debug: [] };
	}
	// 오래된 행은 scoreItems가 버리므로 SQL에서 뺀다. 순위 신호 소스는 나이와 무관하다.
	const cands = await loadCandidates(env.DB, runId, {
		since: now - CONFIG.freshHours * 3600,
		keepSourceIds: SOURCES.filter((s) => s.signal === "rank").map((s) => s.id),
	});
	const scored = scoreItems(cands, sourceById, now);
	// 관심 분야 판정은 글 하나당 한 번만 한다. AI 경로의 두 번째 묶기도 이 결과를 쓴다.
	const interestMemo = new Map<string, boolean>();
	const interestOf = (text: string): boolean => {
		let v = interestMemo.get(text);
		if (v === undefined) {
			v = matchInterest(text);
			interestMemo.set(text, v);
		}
		return v;
	};
	let stories = groupStories(scored, { interest: (s) => interestOf(s.text) });
	let aiUsed = false;
	if (deps.labeler) {
		const shortlist = stories.slice(0, CONFIG.aiShortlist);
		let labels: AiLabels | null = null;
		let recentCount = 0;
		try {
			const recent = await recentSentTitles(
				env.DB,
				now - CONFIG.recentSentHours * 3600,
			);
			recentCount = recent.length;
			labels = await deps.labeler(shortlist, recent);
		} catch {
			console.error("ai labeling failed; using rule-only result");
		}
		if (labels) {
			// 보낸 소식이 없으면 모델이 준 already_sent는 믿지 않는다.
			stories = applyLabels(
				scored,
				shortlist,
				labels,
				interestOf,
				recentCount === 0,
			);
			aiUsed = true;
		}
	}
	const top = selectTop(stories);
	return {
		runId,
		aiUsed,
		items: top.map((s, i) => toItem(s, i + 1)),
		keys: top.flatMap((s) => s.keys),
		debug: stories.slice(0, CONFIG.debugTop).map(toDebug),
	};
}

/** 운영자 웹훅을 앞에 두고 페이지에서 등록한 웹훅을 겹치지 않게 붙인다. */
async function slackTargets(env: Env): Promise<string[]> {
	let subscribers: string[] = [];
	try {
		subscribers = await listSubscribers(env.DB);
	} catch {
		console.error("listing slack subscribers failed");
	}
	const own = env.SLACK_WEBHOOK_URL ? [env.SLACK_WEBHOOK_URL] : [];
	return [...new Set([...own, ...subscribers])];
}

export async function runDigest(
	env: Env,
	slot: number,
	now: number,
	deps: Deps,
): Promise<{ digest: DigestView | null; created: boolean }> {
	const existing = await getDigestBySlot(env.DB, slot);
	if (existing) return { digest: existing, created: false };

	const built = await buildDigest(
		env,
		now,
		deps,
		slot - CONFIG.staleRunSeconds,
	);
	if (built.runId === null) {
		// 놓친 회차는 비워 둔다. 수집이 끝난 뒤 commit=1로 채울 수 있어야 한다.
		console.error(`digest skipped: no fresh collect run (slot ${slot})`);
		return { digest: null, created: false };
	}
	const id = await saveDigest(env.DB, {
		slot,
		runId: built.runId,
		status: built.items.length > 0 ? "done" : "empty",
		aiUsed: built.aiUsed,
		items: built.items,
		keys: built.keys,
		debug: built.debug,
		createdAt: now,
	});
	if (id === null) {
		const raced = await getDigestBySlot(env.DB, slot);
		if (!raced) throw new Error("digest slot conflict without a row");
		return { digest: raced, created: false };
	}
	const digest = await getDigest(env.DB, id, false);
	if (!digest) throw new Error("saved digest not found");
	let result: DigestView = digest;
	const targets = digest.items.length > 0 ? await slackTargets(env) : [];
	if (targets.length > 0) {
		const payload = formatSlack(digest, env.PUBLIC_URL);
		const results = await Promise.all(
			targets.map((url) => sendSlack(url, payload, deps.fetch)),
		);
		// 지워진 웹훅은 자리를 비운다. 운영자 웹훅은 secret이라 여기서 지우지 않는다.
		const gone = targets.filter(
			(url, i) => results[i] === "gone" && url !== env.SLACK_WEBHOOK_URL,
		);
		try {
			await removeSubscribers(env.DB, gone);
		} catch {
			console.error("removing gone slack subscribers failed");
		}
		const slackStatus = results.every((r) => r === "sent") ? "sent" : "failed";
		try {
			await setSlackStatus(env.DB, id, slackStatus);
		} catch {
			console.error(`recording slack status failed (digest ${id})`);
		}
		result = (await getDigest(env.DB, id, false)) ?? { ...digest, slackStatus };
	}
	try {
		await prune(env.DB, now);
	} catch {
		console.error("prune failed");
	}
	return { digest: result, created: true };
}
