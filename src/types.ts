export type Category = "community" | "github" | "video" | "media";
export type Signal = "scored" | "views" | "rank" | "none";
export type ParserKind =
	| "hn"
	| "lobsters"
	| "devto"
	| "geeknews"
	| "github-trending"
	| "feed"
	| "releases";

export interface Source {
	id: string;
	name: string;
	parser: ParserKind;
	category: Category;
	signal: Signal;
	weight: number;
	url: string;
	maxBytes?: number;
}

/** 파서가 돌려주는 항목. 시각은 epoch 초. */
export interface RawItem {
	externalId: string;
	url: string;
	title: string;
	description?: string;
	publishedAt?: number;
	score?: number; // 점수, 조회 수, 오늘 받은 별
	comments?: number;
	rank?: number; // 1부터
}

/** D1에서 읽은 후보. sent는 이미 내보낸 묶음 키인지. */
export interface Candidate {
	sourceId: string;
	externalId: string;
	url: string;
	storyKey: string;
	title: string;
	description: string | null;
	publishedAt: number | null;
	score: number | null;
	comments: number | null;
	rank: number | null;
	firstSeenAt: number;
	sent: boolean;
}

export interface SourceRun {
	runId: number;
	sourceId: string;
	attempt: number;
	ok: boolean;
	itemCount: number;
	error: string | null;
	durationMs: number;
	createdAt: number;
}

export interface SourceRef {
	sourceId: string;
	name: string;
	signal: Signal;
	url: string;
	score: number | null;
	comments: number | null;
	rank: number | null;
}

export interface DigestItem {
	rank: number;
	title: string;
	url: string;
	summary: string | null;
	score: number;
	sources: SourceRef[];
}

export interface DebugEntry {
	title: string;
	score: number;
	category: Category;
	interest: boolean;
	parts: { sourceId: string; position: number; itemScore: number }[];
}

export type DigestStatus = "done" | "empty";
export type SlackStatus = "skipped" | "sent" | "failed";

export interface NewDigest {
	slot: number;
	runId: number | null;
	status: DigestStatus;
	aiUsed: boolean;
	items: DigestItem[];
	keys: string[];
	debug: DebugEntry[];
	createdAt: number;
}

export interface DigestView {
	id: number;
	slot: number;
	status: DigestStatus;
	aiUsed: boolean;
	slackStatus: SlackStatus;
	items: DigestItem[];
	debug?: DebugEntry[];
}
