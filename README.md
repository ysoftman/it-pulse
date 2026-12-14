# it-pulse

하루 두 번 IT 소식을 모아 중요한 몇 개를 골라 주는 Cloudflare Worker다. 고르는 개수는 `src/config.ts`의 `CONFIG.topN`이다.

- Hacker News, GeekNews, GitHub Trending, YouTube, 기술 블로그 등에서 모은다. 소스 목록은 `src/sources.ts`에 있다.
- 소스별 인기도와 여러 곳에 함께 오른 정도로 순위를 매기고, 관심 분야에 가산점을 준다.
- Workers AI가 같은 소식을 묶고 한국어 한 줄 요약을 붙인다. AI가 실패하면 규칙만으로 고른다.
- 웹 페이지에서 누구나 자기 슬랙 채널을 등록해 받을 수 있다(10곳까지).

## 동작 방식

![it-pulse 동작 흐름](docs/flow/flow.gif)

애니메이션 원본은 `docs/flow/index.html`(HyperFrames + GSAP)이고, 고친 뒤 `bash docs/flow/render.sh`로 다시 만든다.

```text
수집 Cron  → Queue(소스마다 메시지 하나) → 소스별 수집 → D1 저장
정리 Cron  → 점수 계산 → 상위 topN개 저장 → 슬랙 발송(설정했을 때)
```

정리 Cron은 수집 Cron보다 조금 뒤에 돈다. 실행 시각은 `wrangler.jsonc`의 `triggers.crons`에 있다.

Cron을 수집과 정리 두 개로 나눈 것은 무료 플랜 한도 때문이다. 무료 플랜은 실행 한 번에 CPU 10ms, 외부 요청 50개, D1 쿼리 50개까지만 허용하고, 넘으면 느려지는 게 아니라 그 실행이 끊긴다. 외부 응답을 기다리는 시간은 CPU 시간에 들지 않지만, 모든 소스를 한 실행에서 파싱하고 저장하면 이 한도를 넘는다. 그래서 수집 Cron은 큐에 소스별 메시지를 넣기만 하고, 소스마다 따로 실행되어 각자 한도를 받는다. 이렇게 나뉜 수집이 끝나기를 한 실행 안에서 기다릴 수 없으므로, 정리는 별도 Cron으로 조금 뒤에 돌린다. 실행당 CPU 한도가 큰 유료 플랜이라면 Cron 하나에서 수집과 정리를 이어서 해도 된다.

수집과 정리는 실행 예정 시각의 분으로 구분한다. 정리 Cron은 정각(분이 0)에, 수집 Cron은 그 밖의 분에 둔다. 정리 시각이나 횟수를 바꾸면 `src/time.ts`의 회차 계산(`latestRegularSlot`)도 함께 고친다.

모두 Cloudflare 무료 플랜(Workers, Cron, Queues, D1, Workers AI) 안에서 돈다.

## 로컬 실행

먼저 저장소 최상위에 `.dev.vars`를 만든다. 로컬 서버만 읽는 설정 파일로, `.gitignore`에 있어 커밋되지 않는다. 고친 뒤에는 서버를 다시 띄운다.

```text
ADMIN_TOKEN=<아무 값>
AI_ENABLED=false
```

- `ADMIN_TOKEN`은 `/admin/run`을 나만 부를 수 있게 막는 비밀 값이다. 수집이나 정리를 Cron을 기다리지 않고 바로 돌릴 때 `Authorization: Bearer <ADMIN_TOKEN>` 헤더에 담아 보낸다. 다른 사람이 수집을 마구 돌려 무료 한도를 쓰거나 슬랙 발송을 일으키지 못하게 하려는 것이다. 값을 넣지 않으면 `/admin/run`은 꺼진다(404).
- `AI_ENABLED=false`는 로컬에서만 AI 호출을 끈다. `wrangler.jsonc`의 `vars`에 있는 같은 이름의 값을 덮어쓰는데, `.dev.vars`는 로컬 서버만 읽으므로 배포한 Worker는 `wrangler.jsonc`의 `"true"`를 따라 AI를 쓴다.

터미널 하나에서 서버를 띄운다. 페이지는 <http://localhost:8787/>에서 열린다.

```bash
bun install
bunx wrangler d1 migrations apply it-pulse --local
# Workers AI 없이 모두 내 컴퓨터에서 돈다
bun run dev:local
```

AI 요약까지 보려면 `.dev.vars`의 `AI_ENABLED`를 `true`로 바꾸고 `bun run dev:local` 대신 `bun run dev`를 쓴다. Workers AI는 원격으로만 돌아서 Cloudflare 로그인과 [Cloudflare 대시보드](https://dash.cloudflare.com/)에서 workers.dev 하위 도메인 등록이 필요하다.

다른 터미널에서 수집과 정리를 바로 돌린다.

```bash
# .dev.vars의 ADMIN_TOKEN을 현재 셸에 불러온다
source .dev.vars
curl -X POST -H "authorization: Bearer $ADMIN_TOKEN" "http://localhost:8787/admin/run?step=collect"
# 수집이 끝난 뒤에 실행한다. /status에서 "no record"인 소스가 없어지면 끝난 것이다.
curl -X POST -H "authorization: Bearer $ADMIN_TOKEN" "http://localhost:8787/admin/run?step=digest&commit=1"
```

## 테스트와 검사

```bash
# Vitest, Workers 런타임(workerd)에서 실행
bun run test
# Biome 포맷·린트 + tsc
bun run check
```

## 배포

처음이면 [Cloudflare 대시보드](https://dash.cloudflare.com/)의 Workers 화면에서 workers.dev 하위 도메인을 먼저 등록한다. 배포한 Worker, D1, Queue와 실행 로그도 대시보드에서 볼 수 있다.

`wrangler.jsonc`의 `vars.PUBLIC_URL`에 `https://it-pulse.<하위 도메인>.workers.dev`를 넣는다(예: `https://it-pulse.ysoftman.workers.dev`). 최초 한 번만 하면 된다. 주소는 Worker 이름과 하위 도메인으로 정해져 바뀌지 않으므로 첫 배포 전에 넣어 둔다. 슬랙 메시지의 "전체 보기" 링크에 쓴다.

```bash
bunx wrangler login
# 최초 한 번만 실행한다. wrangler.jsonc에 새 D1 항목이 자동으로 덧붙는데,
# 그 database_id를 기존 DB 항목에 옮겨 넣고 덧붙은 항목은 지운다.
bunx wrangler d1 create it-pulse
bunx wrangler queues create it-pulse-collect
bunx wrangler d1 migrations apply it-pulse --remote
# 수동 실행용 토큰. 다시 실행하면 값을 바꿀 수 있고, 다시 배포하지 않아도 바로 적용된다
bunx wrangler secret put ADMIN_TOKEN
bun run deploy
```

### DB가 바뀐 버전 배포

`migrations/`에 새 파일이 생긴 버전(테이블 추가, 컬럼 변경 등)은 **반드시 운영 D1에 마이그레이션을 먼저 적용하고 배포한다.** 순서를 바꾸면 새 코드가 아직 없는 테이블을 읽어 페이지가 `500 {"error":"internal error"}`를 돌려준다.

```bash
# 1. 아직 적용하지 않은 마이그레이션을 본다
bunx wrangler d1 migrations list it-pulse --remote
# 2. 운영 D1에 적용한다. 이미 적용한 마이그레이션은 건너뛴다
bunx wrangler d1 migrations apply it-pulse --remote
# 3. 그다음 배포한다
bun run deploy
```

이미 배포해서 500이 나면 2번만 실행하면 된다. 다시 배포할 필요는 없다.

`public/`의 파일(아이콘)은 Workers Static Assets로 Worker를 거치지 않고 바로 나간다.

### 배포한 Worker에서 바로 실행

Cron을 기다리지 않고 수집과 정리를 돌려 볼 때 쓴다. 토큰은 `.dev.vars`의 로컬 값이 아니라 `wrangler secret put ADMIN_TOKEN`으로 넣은 운영 값이다.

```bash
# 운영 토큰을 입력받는다. 화면과 셸 히스토리에 남지 않는다
read -s ADMIN_TOKEN
# 수집. 성공하면 {"runId":…,"enqueued":<소스 수>}가 오고, 소스가 하나씩 수집된다
curl -X POST -H "authorization: Bearer $ADMIN_TOKEN" "https://it-pulse.ysoftman.workers.dev/admin/run?step=collect"
# /status에서 "no record"가 모두 사라진 뒤 정리 미리 보기(저장·슬랙 발송 없음)
curl -X POST -H "authorization: Bearer $ADMIN_TOKEN" "https://it-pulse.ysoftman.workers.dev/admin/run?step=digest"
```

- `401`이 오면 토큰이 틀린 것이다. 저장된 비밀 값은 다시 읽을 수 없으니 `bunx wrangler secret put ADMIN_TOKEN`으로 새로 정한다. 다시 배포하지 않아도 바로 적용된다.
- `curl: (35) … Connection reset`이 오면 쓰는 네트워크가 `workers.dev`를 막고 있는 것이다. 회사망 등에서 생기며, 다른 네트워크(휴대폰 핫스팟 등)에서 실행한다.

## 주소

| 경로                           | 내용                                                |
| ------------------------------ | --------------------------------------------------- |
| `GET /`                        | 최근 회차 소식, 지난 회차, 슬랙 채널 등록, 소스 상태 |
| `GET /d/:id`                   | 지난 회차 하나                                      |
| `GET /api/latest`              | 최근 회차 JSON                                      |
| `GET /api/digests/:id`         | 회차 JSON. `?debug=1`이면 점수 내역 포함            |
| `GET /status`                  | 소스별 최근 수집 결과                               |
| `GET /icon.png`                | 앱 아이콘 원본. 제목 옆에는 `/icon-128.png`를 쓴다  |
| `POST /slack`                  | 페이지의 슬랙 채널 등록·해지 폼                     |
| `POST /admin/run?step=collect` | 수집을 바로 실행                                    |
| `POST /admin/run?step=digest`  | 정리 미리 보기(저장하지 않음). `&commit=1`이면 저장 |

`/admin/run`은 `Authorization: Bearer <ADMIN_TOKEN>` 헤더가 있어야 한다.

## 손보기

- **소스 추가**: `src/sources.ts`에 한 줄 넣고 `bun run scripts/check-sources.ts`로 실제로 읽히는지 본다.
- **가중치 조정**: 점수에 쓰는 숫자는 모두 `src/config.ts`의 `CONFIG`에 있다. `/api/digests/:id?debug=1`로 점수 내역을 본다.
- **관심 분야**: `src/config.ts`의 `INTERESTS`.
- **AI 끄기·모델 바꾸기**: `wrangler.jsonc`의 `vars.AI_ENABLED`, `vars.AI_MODEL`.
- **슬랙 연결**: 아래 "슬랙 연결"을 본다.

### 슬랙 연결

받는 채널은 모두 페이지의 "슬랙 채널로 받기"에서 등록하고, D1 `slack_webhooks` 테이블 한 곳에 저장된다. 운영자 채널도 같은 방법으로 등록한다.

1. <https://api.slack.com/apps>에서 **Create New App** → **From scratch**로 앱을 만들고 워크스페이스를 고른다. 앱 아이콘은 **Basic Information** → **Display Information**에서 `public/icon.png`를 올린다.
2. 왼쪽 메뉴 **Incoming Webhooks**를 켜고, **Add New Webhook to Workspace**로 메시지를 받을 채널을 고른다. 회사 워크스페이스는 관리자 승인이 필요할 수 있다.
3. 나온 `https://hooks.slack.com/services/…` 주소를 페이지의 "슬랙 채널로 받기"에 넣고 **등록**을 누른다. 이 주소만 있으면 누구나 그 채널에 글을 쓸 수 있으니 비밀로 다룬다. 노출됐으면 같은 화면에서 지우고 새로 만든다.

- 다음 정리 Cron부터 뽑힌 소식이 채널로 간다. 회차마다 한 번만 보내고, 뽑힌 소식이 0개면 보내지 않는다. 한 번 보낸 소식은 다음 회차 후보에서 빠진다.
- 등록된 채널에 한꺼번에 보낸다. 모두 받으면 회차에 `sent`, 한 곳이라도 실패하면 `failed`로 기록되고 다시 보내지 않는다. `/status`의 `lastDigest.slackStatus`에서 볼 수 있다.

#### 페이지에서 등록한 채널

- 첫 페이지의 "슬랙 채널로 받기"에서 웹훅 주소를 넣고 등록한다. 운영자 채널을 포함해 `CONFIG.maxSubscribers`(10)곳까지 받고, 페이지에 `등록 수/10`으로 보인다.
- 등록할 때 그 주소로 확인 메시지를 보내 보고, 슬랙이 받지 않으면 등록하지 않는다. `https://hooks.slack.com/services/…` 형식이 아닌 주소에는 요청을 보내지 않는다.
- 해지는 같은 주소를 넣고 해지를 누른다. 발송 때 슬랙이 `403`·`404`·`410`(웹훅 삭제, 채널 보관 등)으로 답하면 그 주소를 목록에서 지운다. 그 밖의 실패는 남겨 두고 다음 회차에 다시 보낸다.
- 웹훅 주소는 D1 `slack_webhooks` 테이블에만 두고 페이지나 로그에 내지 않는다. 운영자가 직접 정리할 때는 아래처럼 한다.

```bash
# 등록된 웹훅 목록
bunx wrangler d1 execute it-pulse --remote --command "SELECT id, url, created_at FROM slack_webhooks"
# 하나 지우기
bunx wrangler d1 execute it-pulse --remote --command "DELETE FROM slack_webhooks WHERE id = 3"
```

예전에는 운영자 채널을 `SLACK_WEBHOOK_URL` secret으로 따로 받았지만, 이제 이 값은 읽지 않는다. 그 채널로 계속 받으려면 같은 주소를 페이지에서 등록하고, secret은 지운다.

```bash
bunx wrangler secret delete SLACK_WEBHOOK_URL
```

#### 로컬에서 시험

Cron을 기다리지 않고 로컬에서 바로 보내 볼 수 있다. 실제 채널에 메시지가 올라간다. 위 "로컬 실행" 순서대로 서버를 띄우고, <http://localhost:8787/#slack>에서 받을 채널을 등록한 뒤 수집하고 `step=digest&commit=1`을 부른다. 로컬 서버는 운영 D1이 아니라 로컬 D1(`.wrangler/state`)을 쓰므로 운영에 등록된 채널로는 가지 않는다.

```bash
# 확인 메시지 없이 로컬 D1에 바로 등록할 때
bunx wrangler d1 execute it-pulse --local --command "INSERT INTO slack_webhooks (url, created_at) VALUES ('https://hooks.slack.com/services/...', unixepoch())"
```

- 응답의 `digest.slackStatus`가 `"sent"`면 채널에 와 있고, `"failed"`면 웹훅 주소를 다시 확인한다.
- `"skipped"`면 로컬 D1에 등록된 채널이 없는 것이다. 위 `SELECT`를 `--local`로 실행해 목록을 본다.
- `created`가 `false`면 이미 저장된 회차라 보내지 않은 것이다. 아래처럼 저장된 회차를 지우고 다시 부른다.
- `409`면 이번 회차에 쓸 수집이 없는 것이다. 회차 시각 1시간 전 이후에 시작한 수집만 쓰므로 `step=collect`부터 다시 한다.
- 메시지의 "전체 보기" 링크는 `PUBLIC_URL`을 쓰므로, 로컬에서 보내도 운영 주소로 연결된다.

`commit=1`은 회차마다 한 번만 저장하고 보낸다. 같은 회차로 다시 보내 보려면 로컬 DB에서 저장된 회차와 발송 기록을 지운다. 수집한 소식은 남으므로 다시 수집하지 않고 바로 `commit=1`을 부르면 된다.

```bash
# 로컬 DB에서 저장된 회차와 발송 기록만 지운다. 운영 D1과는 상관없다
bunx wrangler d1 execute it-pulse --local --command "DELETE FROM sent_keys; DELETE FROM digest_items; DELETE FROM digests;"
```

`sent_keys`는 한 번 보낸 소식을 다음 회차에서 빼려고 남기는 기록이라, 함께 지워야 방금 보낸 소식이 다시 뽑힌다. 수집한 소식까지 모두 처음 상태로 되돌리려면 서버를 멈추고 `rm -rf .wrangler/state`로 로컬 데이터를 지운 뒤 `bunx wrangler d1 migrations apply it-pulse --local`을 다시 실행한다. 이때는 수집부터 다시 한다.

## 무료 플랜 한도

| 항목             | 한도                     | 이 서비스                                                 |
| ---------------- | ------------------------ | --------------------------------------------------------- |
| 실행당 CPU       | 10ms                     | 수집 Cron은 큐에 넣기만 하고, 소스는 하나씩 따로 파싱한다 |
| 실행당 외부 요청 | 50개                     | 수집은 실행 하나가 소스 하나만 읽는다. 정리는 AI 1번과 슬랙 최대 11곳 |
| D1               | 하루 행 쓰기 10만, 500MB | 하루 수천 행. 오래된 기록은 14~30일 뒤 지운다             |
| Queues           | 하루 작업 1만 회         | 소스마다 하루 메시지 2개, 메시지 하나에 작업 약 3회                   |
| Workers AI       | 하루 1만 뉴런            | 하루 2번 호출                                             |
