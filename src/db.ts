import { CONFIG } from "./config";
import { storyKey } from "./rank/storyKey";
import type {
	Candidate,
	DebugEntry,
	DigestItem,
	DigestStatus,
	DigestView,
	NewDigest,
	RawItem,
	SlackStatus,
	SourceRun,
} from "./types";

const DAY = 24 * 3600;

export async function upsertItems(
	db: D1Database,
	sourceId: string,
	runId: number,
	items: RawItem[],
	now: number,
): Promise<void> {
	if (items.length === 0) return;
	const payload = JSON.stringify(
		items.map((item) => ({ ...item, storyKey: storyKey(item.url) })),
	);
	await db
		.prepare(
			`INSERT INTO items (source_id, external_id, url, story_key, title, description,
                   published_at, score, comments, rank, first_seen_at, last_run_id)
SELECT ?1, j.value->>'externalId', j.value->>'url', j.value->>'storyKey', j.value->>'title',
       j.value->>'description', j.value->>'publishedAt', j.value->>'score',
       j.value->>'comments', j.value->>'rank', ?3, ?2
FROM json_each(?4) AS j
WHERE true
ON CONFLICT (source_id, external_id) DO UPDATE SET
  url = excluded.url, story_key = excluded.story_key, title = excluded.title,
  description = excluded.description, published_at = excluded.published_at,
  score = excluded.score, comments = excluded.comments, rank = excluded.rank,
  last_run_id = excluded.last_run_id
WHERE excluded.last_run_id >= items.last_run_id`,
		)
		.bind(sourceId, runId, now, payload)
		.run();
}

export async function recordSourceRun(
	db: D1Database,
	run: SourceRun,
): Promise<void> {
	await db
		.prepare(
			`INSERT OR REPLACE INTO source_runs
  (run_id, source_id, attempt, ok, item_count, error, duration_ms, created_at)
VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`,
		)
		.bind(
			run.runId,
			run.sourceId,
			run.attempt,
			run.ok ? 1 : 0,
			run.itemCount,
			run.error,
			run.durationMs,
			run.createdAt,
		)
		.run();
}

export async function latestRunId(db: D1Database): Promise<number | null> {
	return db.prepare("SELECT MAX(run_id) AS id FROM source_runs").first("id");
}

interface CandidateRow {
	source_id: string;
	external_id: string;
	url: string;
	story_key: string;
	title: string;
	description: string | null;
	published_at: number | null;
	score: number | null;
	comments: number | null;
	rank: number | null;
	first_seen_at: number;
	sent: number;
}

/**
 * fresh를 주면 그 시각보다 오래된 행은 읽지 않는다. 단, keepSourceIds의 행은 나이와
 * 상관없이 읽는다. scoreItems가 어차피 버리는 행만 빼므로 점수 결과는 같다.
 */
export async function loadCandidates(
	db: D1Database,
	runId: number,
	fresh?: { since: number; keepSourceIds: string[] },
): Promise<Candidate[]> {
	const stmt = fresh
		? db
				.prepare(
					`SELECT source_id, external_id, url, story_key, title, description, published_at,
       score, comments, rank, first_seen_at,
       EXISTS (SELECT 1 FROM sent_keys WHERE sent_keys.story_key = items.story_key) AS sent
FROM items WHERE last_run_id = ?1
  AND (COALESCE(published_at, first_seen_at) >= ?2
       OR source_id IN (SELECT value FROM json_each(?3)))
ORDER BY source_id, external_id`,
				)
				.bind(runId, fresh.since, JSON.stringify(fresh.keepSourceIds))
		: db
				.prepare(
					`SELECT source_id, external_id, url, story_key, title, description, published_at,
       score, comments, rank, first_seen_at,
       EXISTS (SELECT 1 FROM sent_keys WHERE sent_keys.story_key = items.story_key) AS sent
FROM items WHERE last_run_id = ?1 ORDER BY source_id, external_id`,
				)
				.bind(runId);
	const { results } = await stmt.all<CandidateRow>();
	return results.map((r) => ({
		sourceId: r.source_id,
		externalId: r.external_id,
		url: r.url,
		storyKey: r.story_key,
		title: r.title,
		description: r.description,
		publishedAt: r.published_at,
		score: r.score,
		comments: r.comments,
		rank: r.rank,
		firstSeenAt: r.first_seen_at,
		sent: r.sent === 1,
	}));
}

export async function recentSentTitles(
	db: D1Database,
	since: number,
): Promise<string[]> {
	const { results } = await db
		.prepare(
			`SELECT di.title AS title FROM digest_items di
JOIN digests d ON d.id = di.digest_id
WHERE d.created_at >= ?1 ORDER BY d.slot, di.rank`,
		)
		.bind(since)
		.all<{ title: string }>();
	return results.map((r) => r.title);
}

export async function saveDigest(
	db: D1Database,
	d: NewDigest,
): Promise<number | null> {
	try {
		await db.batch([
			db
				.prepare(
					`INSERT INTO digests (slot, run_id, status, ai_used, debug, created_at)
VALUES (?1, ?2, ?3, ?4, ?5, ?6)`,
				)
				.bind(
					d.slot,
					d.runId,
					d.status,
					d.aiUsed ? 1 : 0,
					JSON.stringify(d.debug),
					d.createdAt,
				),
			db
				.prepare(
					`INSERT INTO digest_items (digest_id, rank, title, url, summary, score, sources)
SELECT (SELECT id FROM digests WHERE slot = ?1), j.value->>'rank', j.value->>'title',
       j.value->>'url', j.value->>'summary', j.value->>'score', json(j.value->'sources')
FROM json_each(?2) AS j`,
				)
				.bind(d.slot, JSON.stringify(d.items)),
			db
				.prepare(
					`INSERT OR IGNORE INTO sent_keys (story_key, digest_id, sent_at)
SELECT j.value, (SELECT id FROM digests WHERE slot = ?1), ?3
FROM json_each(?2) AS j`,
				)
				.bind(d.slot, JSON.stringify(d.keys), d.createdAt),
		]);
	} catch (e) {
		if (
			e instanceof Error &&
			/UNIQUE constraint failed: digests\.slot/.test(e.message)
		) {
			return null;
		}
		throw e;
	}
	return db
		.prepare("SELECT id FROM digests WHERE slot = ?1")
		.bind(d.slot)
		.first<number>("id");
}

export async function countSubscribers(db: D1Database): Promise<number> {
	return (
		(await db
			.prepare("SELECT COUNT(*) AS n FROM slack_webhooks")
			.first<number>("n")) ?? 0
	);
}

export async function listSubscribers(db: D1Database): Promise<string[]> {
	const { results } = await db
		.prepare("SELECT url FROM slack_webhooks ORDER BY id")
		.all<{ url: string }>();
	return results.map((r) => r.url);
}

/** 자리가 남았을 때만 넣는다. 세는 것과 넣는 것을 한 문장에서 해 동시 등록에도 max를 넘지 않는다. */
export async function addSubscriber(
	db: D1Database,
	url: string,
	now: number,
	max: number,
): Promise<"added" | "exists" | "full"> {
	const res = await db
		.prepare(
			`INSERT OR IGNORE INTO slack_webhooks (url, created_at)
SELECT ?1, ?2 WHERE (SELECT COUNT(*) FROM slack_webhooks) < ?3`,
		)
		.bind(url, now, max)
		.run();
	if (res.meta.changes > 0) return "added";
	const exists = await db
		.prepare("SELECT 1 AS e FROM slack_webhooks WHERE url = ?1")
		.bind(url)
		.first("e");
	return exists === null ? "full" : "exists";
}

export async function removeSubscriber(
	db: D1Database,
	url: string,
): Promise<boolean> {
	const res = await db
		.prepare("DELETE FROM slack_webhooks WHERE url = ?1")
		.bind(url)
		.run();
	return res.meta.changes > 0;
}

export async function removeSubscribers(
	db: D1Database,
	urls: string[],
): Promise<void> {
	if (urls.length === 0) return;
	await db
		.prepare(
			"DELETE FROM slack_webhooks WHERE url IN (SELECT value FROM json_each(?1))",
		)
		.bind(JSON.stringify(urls))
		.run();
}

export async function setSlackStatus(
	db: D1Database,
	digestId: number,
	status: "sent" | "failed",
): Promise<void> {
	await db
		.prepare("UPDATE digests SET slack_status = ?1 WHERE id = ?2")
		.bind(status, digestId)
		.run();
}

interface DigestRow {
	id: number;
	slot: number;
	status: DigestStatus;
	ai_used: number;
	slack_status: SlackStatus;
	debug: string;
}

async function toView(
	db: D1Database,
	row: DigestRow | null,
	withDebug: boolean,
): Promise<DigestView | null> {
	if (!row) return null;
	const { results } = await db
		.prepare(
			`SELECT rank, title, url, summary, score, sources FROM digest_items
WHERE digest_id = ?1 ORDER BY rank`,
		)
		.bind(row.id)
		.all<{
			rank: number;
			title: string;
			url: string;
			summary: string | null;
			score: number;
			sources: string;
		}>();
	const items: DigestItem[] = results.map((r) => ({
		rank: r.rank,
		title: r.title,
		url: r.url,
		summary: r.summary,
		score: r.score,
		sources: JSON.parse(r.sources),
	}));
	const view: DigestView = {
		id: row.id,
		slot: row.slot,
		status: row.status,
		aiUsed: row.ai_used === 1,
		slackStatus: row.slack_status,
		items,
	};
	if (withDebug) view.debug = JSON.parse(row.debug) as DebugEntry[];
	return view;
}

const DIGEST_COLUMNS =
	"id, slot, status, ai_used, slack_status, debug FROM digests";

export async function getDigest(
	db: D1Database,
	id: number | "latest",
	withDebug: boolean,
): Promise<DigestView | null> {
	const stmt =
		id === "latest"
			? db.prepare(`SELECT ${DIGEST_COLUMNS} ORDER BY slot DESC LIMIT 1`)
			: db.prepare(`SELECT ${DIGEST_COLUMNS} WHERE id = ?1`).bind(id);
	return toView(db, await stmt.first<DigestRow>(), withDebug);
}

export async function getDigestBySlot(
	db: D1Database,
	slot: number,
): Promise<DigestView | null> {
	const row = await db
		.prepare(`SELECT ${DIGEST_COLUMNS} WHERE slot = ?1`)
		.bind(slot)
		.first<DigestRow>();
	return toView(db, row, false);
}

export async function listDigests(
	db: D1Database,
	limit: number,
): Promise<{ id: number; slot: number }[]> {
	const { results } = await db
		.prepare("SELECT id, slot FROM digests ORDER BY slot DESC LIMIT ?1")
		.bind(limit)
		.all<{ id: number; slot: number }>();
	return results;
}

export async function lastDigestSummary(db: D1Database): Promise<{
	id: number;
	slot: number;
	status: DigestStatus;
	aiUsed: boolean;
	slackStatus: SlackStatus;
} | null> {
	const row = await db
		.prepare(
			"SELECT id, slot, status, ai_used, slack_status FROM digests ORDER BY slot DESC LIMIT 1",
		)
		.first<{
			id: number;
			slot: number;
			status: DigestStatus;
			ai_used: number;
			slack_status: SlackStatus;
		}>();
	if (!row) return null;
	return {
		id: row.id,
		slot: row.slot,
		status: row.status,
		aiUsed: row.ai_used === 1,
		slackStatus: row.slack_status,
	};
}

export async function sourceStatus(
	db: D1Database,
): Promise<{ runId: number | null; runs: SourceRun[] }> {
	const runId = await latestRunId(db);
	if (runId === null) return { runId, runs: [] };
	const { results } = await db
		.prepare(
			`SELECT r.run_id, r.source_id, r.attempt, r.ok, r.item_count, r.error,
       r.duration_ms, r.created_at
FROM source_runs r
WHERE r.run_id = ?1
  AND r.attempt = (SELECT MAX(attempt) FROM source_runs
                   WHERE run_id = r.run_id AND source_id = r.source_id)
ORDER BY r.source_id`,
		)
		.bind(runId)
		.all<{
			run_id: number;
			source_id: string;
			attempt: number;
			ok: number;
			item_count: number;
			error: string | null;
			duration_ms: number;
			created_at: number;
		}>();
	return {
		runId,
		runs: results.map((r) => ({
			runId: r.run_id,
			sourceId: r.source_id,
			attempt: r.attempt,
			ok: r.ok === 1,
			itemCount: r.item_count,
			error: r.error,
			durationMs: r.duration_ms,
			createdAt: r.created_at,
		})),
	};
}

export async function prune(db: D1Database, now: number): Promise<void> {
	const itemCut = now - CONFIG.itemRetentionDays * DAY;
	const runCut = now - CONFIG.runRetentionDays * DAY;
	const sentCut = now - CONFIG.sentRetentionDays * DAY;
	await db.batch([
		db
			.prepare(
				"DELETE FROM items WHERE first_seen_at < ?1 AND last_run_id < ?1",
			)
			.bind(itemCut),
		db.prepare("DELETE FROM source_runs WHERE created_at < ?1").bind(runCut),
		db.prepare("DELETE FROM sent_keys WHERE sent_at < ?1").bind(sentCut),
	]);
}
