export interface CollectMessage {
	runId: number;
	sourceId: string;
}

export interface Env {
	DB: D1Database;
	COLLECT_QUEUE: Queue<CollectMessage>;
	AI: Ai;
	AI_ENABLED: string;
	AI_MODEL: string;
	PUBLIC_URL?: string;
	ADMIN_TOKEN?: string;
	SLACK_WEBHOOK_URL?: string;
}
