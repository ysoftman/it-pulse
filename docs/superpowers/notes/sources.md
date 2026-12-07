# 소스 확인 기록

2026-12-07에 로컬 머신에서 `bun run scripts/check-sources.ts`로 확인했다. 네트워크에 따라 결과가 다를 수 있다.

## 뺀 소스

| id | 주소 | 오류 | 비고 |
| --- | --- | --- | --- |
| yt-theo | `https://www.youtube.com/feeds/videos.xml?channel_id=UCIftlCAyhF8R1WnsgPPjI6Q` | no items | 핸들 `@t3dotgg` 페이지에서 얻은 채널 ID다. 피드는 HTTP 200이지만 항목이 없고 채널 이름이 `butt hair consumer handbook`으로 나온다. 핸들을 다시 조회해도 같았다. 다른 주소는 시도하지 않았다(추측한 ID는 쓰지 않는다). |

## 참고

- `rel-kubernetes`, `rel-deno`, `rel-nextjs`, `rel-pytorch`, `rel-ollama`, `rel-typescript`는 주소가 응답하지만 최근 항목이 모두 걸러져 건수가 0이다(오류 아님).
- 피드 크기 때문에 `maxBytes`를 따로 둔 소스는 없다. 모든 피드가 기본 `CONFIG.maxBytes`에서 항목을 얻었다.
