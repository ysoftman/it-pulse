-- 웹 페이지에서 등록한 슬랙 웹훅. 운영자 웹훅(SLACK_WEBHOOK_URL)은 여기에 두지 않는다.
CREATE TABLE slack_webhooks (
  id INTEGER PRIMARY KEY,
  url TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);
