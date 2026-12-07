-- 슬랙으로 받을 채널의 웹훅. 웹 페이지에서 등록하며, 발송 대상은 이 테이블뿐이다.
CREATE TABLE slack_webhooks (
  id INTEGER PRIMARY KEY,
  url TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);
