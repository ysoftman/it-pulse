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
	/** 배포된 버전 정보. timestamp 가 업로드(배포) 시각이다. */
	CF_VERSION_METADATA?: WorkerVersionMetadata;
}
