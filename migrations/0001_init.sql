CREATE TABLE items (
  id INTEGER PRIMARY KEY,
  source_id TEXT NOT NULL,
  external_id TEXT NOT NULL,
  url TEXT NOT NULL,
  story_key TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  published_at INTEGER,
  score INTEGER,
  comments INTEGER,
  rank INTEGER,
  first_seen_at INTEGER NOT NULL,
  last_run_id INTEGER NOT NULL,
  UNIQUE (source_id, external_id)
);
CREATE INDEX idx_items_run ON items (last_run_id);
CREATE INDEX idx_items_first_seen ON items (first_seen_at);

CREATE TABLE source_runs (
  run_id INTEGER NOT NULL,
  source_id TEXT NOT NULL,
  attempt INTEGER NOT NULL,
  ok INTEGER NOT NULL,
  item_count INTEGER NOT NULL,
  error TEXT,
  duration_ms INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (run_id, source_id, attempt)
);

CREATE TABLE digests (
  id INTEGER PRIMARY KEY,
  slot INTEGER NOT NULL UNIQUE,
  run_id INTEGER,
  status TEXT NOT NULL,
  ai_used INTEGER NOT NULL,
  slack_status TEXT NOT NULL DEFAULT 'skipped',
  debug TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE digest_items (
  digest_id INTEGER NOT NULL,
  rank INTEGER NOT NULL,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  summary TEXT,
  score REAL NOT NULL,
  sources TEXT NOT NULL,
  PRIMARY KEY (digest_id, rank)
);

CREATE TABLE sent_keys (
  story_key TEXT PRIMARY KEY,
  digest_id INTEGER NOT NULL,
  sent_at INTEGER NOT NULL
);
