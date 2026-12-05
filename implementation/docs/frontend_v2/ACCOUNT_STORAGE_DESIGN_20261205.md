# 계정 저장 — 로그인한 계정별 개인 자료를 비공개 Worker에 저장 (설계, 오너 승인 요청)

- 작성: Main, 2026-12-05. 오너 12/5 결정(0절)에 따른 설계. 이 문서는 설계만 담는다. 코드·Worker·워크플로·가드·CSP는 바꾸지 않는다. 승인은 10절 목록으로 한 번에 받고, 구현은 승인 뒤 항목별 PR로 나눈다.
- 기준: 공개 저장소 `9c39029f`(묶음 A Worker 경로 `/kis/pack` #665 병합 뒤), 명세 v7(`origin/claude/spec-v7-20261205`의 `SCREEN_SPEC_20261129.md`), 묶음 A 문서 `BUNDLE_A_PRIVATE_READS_20261204.md`(DC-109).
- 표시: **[확인]** 코드·파일에서 직접 확인한 사실, **[확인: Cloudflare 문서]** 12/5에 Cloudflare 공식 문서에서 다시 확인한 숫자(문서와 수정일을 함께 적음), **[가정]** 추정이나 제안, **확인 필요** 아직 확인하지 않은 것.

---

## 0. 오너 결정 12/5 (요구 사항)

개인 자료는 로그인한 계정별로 저장하고, 저장 위치는 비공개 Worker다. 설계 문서를 먼저 쓰고(묶음 A처럼), 코드·Worker 변경은 오너 승인 뒤에 한다. 승인은 한 번에 모두 요청한다.

1. 대상: 즐겨찾기(최대 8), 최근 검색(최대 6), 보유 장부, 내 설정(QGV), 내 판단(매크로), 차트 노트, 프롬프트 내 사본. 가격과 KIS 값은 저장하지 않는다.
   - 차트 노트는 사용자가 그린 시각·가격 좌표를 담고, 그 좌표가 KIS 종가와 같을 수 있다(3.3). 그래서 이 설계는 1단계 계정 저장에서 차트 노트를 빼고 「이 기기에만」으로 두며, 오너에게 묻는다(11절 Q14).
2. 동작: 로그인하면 계정에 저장하고 계정에서 읽는다. 로그인하지 않으면 지금처럼 이 기기에만. 입력이 없으면 개발자 기본값을 쓰고 기본값이라고 보인다(기능 명세 공통 규칙). 화면 문구는 「이 계정에 저장」과 「이 기기에만」을 구분한다.
3. 기기 자료가 있는 상태로 처음 로그인하면 「계정으로 올리기」 또는 「계정 것 쓰기」를 묻는다. 묻지 않고 덮어쓰지 않는다.
4. 두 기기에서 고칠 때: 버전 번호를 확인해, 앞선 쓰기를 보지 못한 나중 쓰기가 그것을 덮지 않게 한다. 충돌하면 사용자에게 알리고 고르게 한다.
5. 경계: 오너 구글 인증과 허용 이메일 목록은 그대로. 읽기·쓰기 경로는 정해진 모양만 받는다. 크기 상한. 본문은 기록(로그)하지 않는다. 자료는 공개 저장소·Pages·Actions로 가지 않는다. 기존 백업·복원은 유지. 로그인 없이 공개 구역에 들어오면 이 경로를 부르지 않는다(로그인 뒤에만).
6. 문서에 담을 것: 경로 목록, 저장소 종류(무료)와 한도, 속도 제한을 기존 읽기와 함께 쓸지 따로 쓸지, CSP·가드 변경, 되돌리기, 저장 형식, 시험 계획, 열린 질문과 권장 답.
7. 단계: 1단계의 「기기 자료 저장·백업」을 「계정 저장(로그인) + 기기 저장(비로그인) + 백업」으로 바꾼다. 이 결정으로 바뀌어야 할 명세 v7 문구를 표로 낸다(9절).

추가 요구(12/5, Codex 검토 대상): 기존 보유 장부 형식 `device-actual-holdings/1`은 「이 기기에만」 소유를 요구한다. 계정용 새 판, 올리기·내리기 변환, 저장·백업 뒤 행·분모·가중 점수가 같다는 시험을 정한다(6절).

---

## 1. 현재 상태 [확인]

### 1.1 Worker `private-investment-history`

- 출처: `Origin`이 정확히 Pages 출처 하나일 때만(`implementation/worker/src/index.js:2`, `:834`). 메서드는 `GET`, `OPTIONS`만(`:839`). 사전 요청은 `GET` + `Authorization` 헤더만 허용(`:850-858`).
- 인증: `Authorization: Bearer <구글 access token>`을 `tokeninfo`로 확인. `aud == GOOGLE_CLIENT_ID`, `email == ALLOWED_EMAIL`(문자열 하나), `email_verified`(`:544-567`). 허용 이메일은 사실상 오너 한 명이다.
- 속도 제한: Durable Object `HistoryRateLimiter` 하나(`idFromName('history-owner-v1')`, `:569-583`)를 모든 경로가 함께 쓴다. 1분 12회(`wrangler.toml:11`, 12 초과는 거절 `:913`), 간격 5초(`:62`), 동시에 한 요청(lease 15초, `:71`).
- 저장소 바인딩: SQLite Durable Object 하나뿐(`wrangler.toml:13-19`, `new_sqlite_classes = ["HistoryRateLimiter"]`). KV·R2·D1 없음. 시험이 소스에 `KV|R2|D1`과 `console.`이 없음을 고정한다(`worker/tests/worker.test.mjs:626-630`). 설정 시험이 SQLite DO와 관측 끔을 고정한다(`:631-641`).
- 기록: `[observability] enabled = false`(`wrangler.toml:7-8`). 소스에 로그 호출 없음.
- 배포: 수동 워크플로 `.github/workflows/private-history-deploy.yml`(기본 브랜치, 환경 `private-worker`, 모의 시험 → `deploy_private_history_worker.py deploy` → 익명 거절 확인). 익명 확인은 `/history` 하나만 본다(`tools/deploy_private_history_worker.py:191-197`).
- 배포 권한: `deployment-prerequisites.json:46` `sqlite_durable_object_permission_included: true`, `:109` 「SQLite DO 바인딩은 무료 호환 `new_sqlite_classes`로」. 토큰 권한 목록(`:9-42`)에 D1 권한은 없다.
- 묶음 A(DC-109)가 이미 바꾼 것: `GET /kis/pack?population=operating`(`index.js:393-410`, `:810`, `:842-846`). 이 설계는 `/kis/*`와 그 제한기를 건드리지 않는다.

### 1.2 지금 기기에 저장하는 곳

새 화면(`web_app_scope/`)은 아직 기기 저장이 없다. 「모든 선택은 이번 방문의 메모리에만」(`web_app_scope/scope-screens.js:7-9`). 옛 앱 저장 층 `web_app/store.js:37-56`의 키를 그대로 재사용할 계획이다(P1_DATA_LAYER 7절).

| 대상 | 지금 기기 키(파일:줄) | 지금 상한 | 기기 백업 포함 |
|---|---|---|---|
| 즐겨찾기(★, 최대 8) | 없음(새 기능, DC-42). 옛 「관심 기업」 `investment.web.v1.personal`(최대 2,000)과 다름 | — | — |
| 최근 검색(최대 6) | `investment.web.v1.recent-search`(`store.js:52`, `home-screen.js:24`) | 6개, 기업 키만, 검색어 없음(`store.js:57`) | 아니오 |
| 보유 장부 | IndexedDB `investment-device-actual-v1`의 `snapshots/actual`(`device-actual.js:9`), 스키마 `device-actual-holdings/1`(`:8`) | 파일 128 KiB(`:11`) | 예(/4·/5 `portfolio`) |
| 내 설정(QGV) | `investment.web.v1.profile-drafts-v2`(`store.js:41`, `device-profiles.js:140`, `device-profile-drafts/2`) | — | 예(`profiles`) |
| 내 판단(매크로) | `investment.web.v1.macro-cycle-user-estimate`(`macro-cycle-ring.js:19`, `/2`) | 16 MiB(`:20`) | /5만 |
| 차트 노트 | `investment.web.v1.chart-user-objects`(`chart-workbench.js:180`, `chart-user-objects/1`) | 500개, 글 500자(`:180`) | /5만 |
| 프롬프트 내 사본 | `investment.web.v1.prompt-personal-copies`(`store.js:54`) | 100개 × 50,000자(`store.js:60`) | 아니오 |

- 같은 IndexedDB에 `market`(시세), `api-settings`(API 키), `google-sheet-settings`가 있다(`device-actual.js:9-10`). **이것들은 올리지 않는다.**
- 백업: `device-backup.js` `investment-device-backup/4`(기본)·`/5`(차트·매크로 포함), 파일 `investment-personal.json`(`:10`, `:68`). 복원은 기기에 쓰고 /5 사용자 객체는 합친다.
- 조회 순서 계약: 「계정 설정 → 이 브라우저 → 개발자 기본값」, 지금은 계정 층이 없음(`docs/FRONTEND_DATA_CONTRACT.md:300-311`). 이 설계가 그 계정 층이다.

### 1.3 CSP와 가드

- 옛 화면 `web_app/index.html:5`의 `connect-src`에 Worker 주소가 이미 있다. 새 화면 `web_app_scope/index.html:5`는 지금 `connect-src 'self'`이고, 묶음 A 승인(DC-109)이 Worker 주소·GIS를 더한다(묶음 A 3절). 그 CSP가 먼저 들어가야 이 기능도 돈다.
- Pages 가드: 공개 코드의 비공개 경로 검사 `PRIVATE_PATH_CODE`(`tools/pages_artifact_guard.py:406`)가 `/kis/`, `/lab/`, `/private/`를 잡는다. 예외는 `kis-private.js` 하나, 고정 해시와 경로 목록(`:432-438`).

---

## 2. 저장소 종류 — SQLite Durable Object (무료)

| | KV | D1 | **SQLite Durable Object (권장)** |
|---|---|---|---|
| 일관성 | 최종 일관(전파 최대 약 60초) | 강한 일관(주 DB) | 객체 하나 안에서 강한 일관, 요청이 차례로 처리됨 |
| 버전 비교 후 쓰기 | 믿을 수 없음(동시 쓰기·지연 읽기) | `UPDATE … WHERE version=?`로 가능 | 트랜잭션 안에서 읽고 비교하고 씀 |
| 무료 쓰기 한도 | 하루 1,000회, 같은 키 초당 1회 (고르지 않은 방식이라 다시 확인하지 않음) | 하루 10만 행 (고르지 않은 방식이라 다시 확인하지 않음) | SQLite 행 쓰기 하루 100,000 [확인: Cloudflare 문서, DO Pricing 2026-11-13] |
| 이 저장소에서 더 필요한 것 | 새 리소스, 시험 고정(`worker.test.mjs:630`) 수정 | 새 DB 생성, 토큰에 D1 권한 추가(지금 목록에 없음), 시험 고정 수정 | 클래스 하나와 이전(migration) 한 줄. 이미 쓰는 방식, 토큰 권한 추가 없음 |

- 결정: **새 SQLite DO 클래스 `AccountStore`, 바인딩 `ACCOUNT_STORE`, 이전 태그 `v2` `new_sqlite_classes = ["AccountStore"]`**. 계정마다 객체 하나(`idFromName('account-store/1:' + sha256hex(검증된 이메일 소문자))`). 원래 이메일은 키·응답·기록 어디에도 쓰지 않는다.
- 무료 요금제에서 SQLite DO를 쓸 수 있다는 것은 이 저장소가 이미 기대고 있다 [확인: `wrangler.toml:17-19`, `deployment-prerequisites.json:109`].
- 무료 한도 [확인: Cloudflare 문서, 12/5 확인]:
  - Durable Objects **Pricing** 문서(2026-11-13 수정), Workers Free 요금제: 요청 하루 100,000, 지속 시간(duration) 하루 13,000 GB-s, SQLite 행 읽기 하루 5,000,000, 행 쓰기 하루 100,000, 저장 합계 5 GB. 「If you exceed any one of the free tier limits, further operations of that type will fail with an error」(한도 하나라도 넘으면 그 종류의 작업은 오류로 실패). 하루 한도는 00:00 UTC에 다시 찬다. Free 요금제는 SQLite 저장 DO만 만들 수 있다.
  - Durable Objects **Limits** 문서(2026-11-13): 객체 하나의 저장 1 GB(Free, Paid는 10 GB), 키+값 하나 8 MB 이하, 요청당 CPU 기본 30초.
  - Workers **Limits** 문서(2026-11-25): Free 요청 하루 100,000, HTTP 요청당 CPU 10 ms.
  - 앞 판의 「값(행) 하나 2 MB」는 틀렸다. 문서 값은 키+값 8 MB다. 이 설계에서 가장 큰 행(프롬프트 사본 512 KiB)은 그 안에 든다.
- 예상 사용 [가정]: 오너 한 명, 하루 읽기 ≤300·쓰기 ≤500(4절 상한) → 행 쓰기 ≤ 약 1,500(문서 + 예산 행) = 무료의 약 1.5%. 저장 ≤ 1.5 MiB.
- 한도를 넘으면: 그 작업은 실패하고 과금되지 않는다(Workers Free, 위 Pricing 문서). 계정 경로는 DO·저장 실패(한도 오류, `SQLITE_FULL` 포함)를 모두 503 `ACCOUNT_STORE_UNAVAILABLE`로 답하고 다시 시도하지 않는다. 유료 요금제로 올리거나 지출 설정을 켜지 않는다. 배포 기록에는 배포 전 직전 Worker 버전 ID를 적는다(오너 조건 3, 8절).

---

## 3. 경로와 저장 형식

### 3.1 경로 목록

| 메서드 · 경로 | 하는 일 | 응답 |
|---|---|---|
| `GET /private/data` (질의 없음) | 종류별 목록: 버전, 바뀐 때, 바이트 | `{schema:'account-index/1', kinds:{<kind>:{version, updated_at, bytes}}, limits:{<kind>:bytes, total:bytes}}` |
| `GET /private/data/<kind>` | 한 종류 읽기 | `{schema:'account-doc/1', kind, version, updated_at, body}`. 없으면 `version:0, body:null`(200) |
| `PUT /private/data/<kind>` | 한 종류 쓰기 또는 지우기 | 200 `{schema:'account-doc/1', kind, version, updated_at}` |

- `<kind>`는 정확히 6개: `favorites`, `recent`, `holdings`, `qgv-settings`, `macro-judgement`, `prompt-copies`. `chart-notes`는 1단계에 없다(3.3, 11절 Q14). 그 밖은 `ROUTE_NOT_FOUND` 404. 질의·조각(`#`)이 있으면 400.
- PUT 본문: `{schema:'account-put/1', base_version:<정수 ≥0>, body:<종류별 모양 또는 null>}`. `body:null`은 지우기다(본문을 비우고 버전은 올려 흔적을 남김). 그래서 `DELETE` 메서드는 만들지 않는다(사전 요청 허용 메서드를 `GET, PUT` 둘로 줄임).
- 버전을 `If-Match` 헤더 대신 본문 `base_version`에 둔다. 이유: 허용 헤더가 `Authorization, Content-Type` 둘로 끝나고, 버전도 엄격 검사하는 JSON 안에 있다(11절 Q2).
- 오류 코드(본문은 언제나 `{error:{code}}` 고정형): 400 `REQUEST_INVALID`·`ACCOUNT_DOC_INVALID`, 403 `AUTH_FORBIDDEN`, 409 `VERSION_CONFLICT`, 413 `ACCOUNT_DOC_TOO_LARGE`·`ACCOUNT_TOTAL_TOO_LARGE`, 415 `CONTENT_TYPE_INVALID`, 429 `ACCOUNT_RATE_LIMITED`(+`Retry-After`), 503 `ACCOUNT_STORE_UNAVAILABLE`.
- 409만 추가 칸이 있다: `{error:{code:'VERSION_CONFLICT'}, current:{version, updated_at, body}}`. 충돌 창에 바로 쓰도록 계정 사본을 함께 준다(같은 사람·같은 인증이라 경계 변화 없음, 읽기 1회 절약).

### 3.2 공통 규칙

- 출처 검사, `tokeninfo` 인증, `Cache-Control: private, no-store, max-age=0`, `Vary: Origin`은 지금과 같다. 허용 이메일 비교(`index.js:564`)는 바꾸지 않는다.
- 사전 요청: `/private/data*`에서만 `Access-Control-Request-Method`가 `GET`(헤더 `authorization`) 또는 `PUT`(헤더 `authorization, content-type`)일 때 허용. 기존 `/kis/*`, `/history`의 사전 요청 규칙은 그대로.
- PUT: `Content-Type: application/json`만. Worker는 본문을 **읽으며 바이트만 센다**(상한 넘으면 즉시 413). 해석하지 않고 바이트 그대로 DO에 넘긴다. 해석·검사·저장은 DO가 한다. Worker CPU(무료 10 ms)를 아끼고, DO는 따로 CPU를 쓴다(DO 요청당 CPU 기본 30초 [확인: Cloudflare 문서, DO Limits 2026-11-13]).
- 모양 검사(DO): 모든 단계에서 정해진 키만(남는 키·빠진 키는 400), 문자열 길이, 배열 수, 숫자 모양. 깊은 의미 검사는 화면이 기존 검증기로 다시 한다(받은 계정 사본이 검증에 실패하면 쓰지 않고 알림).
- 기록: `console`을 쓰지 않는 지금 규칙(`worker.test.mjs:630`)을 유지한다. 관측도 끈 채로 둔다. 본문·이메일·해시는 응답 헤더·오류에 넣지 않는다.
- 공개 저장소·Pages·Actions로 가는 길 없음: 배포 워크플로는 DO를 읽지 않고, 내보내기 작업을 만들지 않으며, 시험은 합성 자료만 쓴다.

### 3.3 종류별 모양과 상한 (본문 UTF-8 바이트)

| kind | 본문 모양 | 상한 |
|---|---|---|
| `favorites` | `{schema:'account-favorites/1', items:['COMPANY:<id>', … ≤8, 중복 없음]}` | 2 KiB |
| `recent` | `{schema:'account-recent/1', items:[≤6, 'COMPANY:<id>']}` (검색어 없음, `store.js:57` 모양) | 2 KiB |
| `holdings` | `account-actual-holdings/1`(6절) | 128 KiB (기기 파일 상한과 같음) |
| `qgv-settings` | `{schema:'account-qgv-settings/1', doc:<device-profile-drafts/2 그대로>}` | 64 KiB |
| `macro-judgement` | `{schema:'account-macro-judgement/1', export:<macro-cycle-user-estimate/2 내보내기>}` | 256 KiB |
| ~~`chart-notes`~~ | 1단계 제외 — 아래 「차트 노트」와 11절 Q14 | — |
| `prompt-copies` | `{schema:'account-prompt-copies/1', copies:{<프롬프트 id>:<글 ≤50,000자>}}` | 512 KiB |
| 계정 합계 | | 1.5 MiB |

- 가격·환율·시세 기록·KIS 값·API 키·시트 설정 칸은 어느 모양에도 없다. 그런 키가 오면 「정해진 키만」 규칙으로 400이다.
- **차트 노트 (Codex #671 판정 차단 1 반영)** [확인]: `chart-user-objects/1`의 항목은 `chart-annotation/1`(`points:[{time, price}]`)과 `chart-scenario/1`(`levels[].price`, `invalidation_price`, `anchor_time`)이고, 각 항목에 상장 기호(`symbol`)와 가격 기준(`RAW_CLOSE`)이 붙는다(`chart-workbench.js:196-210`). 점은 사용자가 누른 위치의 가격이지만, 키보드로 찍으면 그 봉의 종가를 그대로 쓴다(`:1185`). 비공개 차트의 봉은 KIS 일봉이다. 그래서 차트 노트를 계정에 저장하면 「기호 + 날짜 + KIS 종가와 같은 값」이 비공개 Worker 저장소에 남을 수 있다. 이것은 오너 결정의 「가격과 KIS 값은 저장하지 않는다」와 기존 저장 정책(2026-10-20 6항: 사용자가 그린 좌표는 **이 브라우저에만**, `chart-workbench.js:10-15`)에 걸린다.
  - 1단계: 차트 노트는 계정 경로에 없다. 로그인 여부와 관계없이 지금처럼 이 브라우저에만 저장하고 기존 파일 백업에 들어간다. 표시는 「이 기기에만」.
  - 오너가 11절 Q14에서 계정 저장을 고르면, 그때 `chart-notes` 종류를 다시 넣는다: DO는 `chart-workbench.js`의 정확한 칸 검사(`NOTE_FIELDS`·`SCENARIO_FIELDS`, `:196-210`)를 그대로 적용하고, 상한 512 KiB, 문구는 「사용자가 그린 좌표 · KIS 종가와 같을 수 있음」.
- 기기 자료가 상한보다 크면(예: 프롬프트 사본 100개 × 50,000자) 올리기를 413으로 거절하고 「계정 한도를 넘어 이 기기에만 남습니다」라고 쓴다. 기기 자료는 지우지 않는다(11절 Q5). 이 문구는 **이미 기기에 있던 자료를 올리다 실패한 경우에만** 쓴다. 로그인 중 새 고침이 413이면 저장되지 않은 것이다(5.1).

### 3.4 저장 형식 (계정 DO 안의 SQLite)

```
docs(kind TEXT PRIMARY KEY, schema TEXT NOT NULL, version INTEGER NOT NULL, updated_at TEXT NOT NULL,
     bytes INTEGER NOT NULL, sha256 TEXT NOT NULL, body TEXT)        -- body NULL = 지운 흔적
budget(id INTEGER PRIMARY KEY CHECK (id = 1), state TEXT NOT NULL)   -- 4절 계정 경로 예산(시각과 수만)
meta(key TEXT PRIMARY KEY, value TEXT NOT NULL)                       -- store_schema = 'account-store/1'
```

### 3.5 버전 확인

- 버전은 종류마다 정수다. 0 = 한 번도 안 씀. PUT은 DO 트랜잭션 안에서 `base_version == 현재 version`일 때만 `version + 1`로 쓴다. 다르면 아무것도 쓰지 않고 409.
- 지우기도 버전을 올린다. 그래서 지운 뒤 옛 버전을 본 기기가 조용히 되살리지 못한다.
- 같은 내용(같은 sha256)을 다시 쓰면 버전을 올리지 않고 200으로 지금 버전을 준다(멱등).

---

## 4. 속도 제한 — 기존 읽기와 따로

- 계정 경로는 `HistoryRateLimiter`를 **거치지 않는다**. 저장이 KIS·팩 읽기(1분 12회, 5초 간격, 동시 1건)를 막지 않게 하기 위해서다. 기존 제한기와 그 시험(`lease-deadline.test.mjs:27` 「12 유지」)은 그대로다.
- 대신 계정 DO가 같은 트랜잭션에서 예산을 센다(계정별): 읽기 1분 30회; 쓰기 1분 20회, 간격 1초 이상, 하루 500회. 넘으면 429 `ACCOUNT_RATE_LIMITED` + `Retry-After`.
- 근거 [가정]: 화면은 같은 종류의 고침을 2초 묶어 한 번 쓰고, 최근 검색은 30초에 한 번까지만 쓴다. 로그인 한 번 = 목록 1회 + 필요한 종류 읽기(첫 화면은 즐겨찾기·최근 2회). 사람이 하루에 500번 넘게 저장할 일은 드물고, 넘어도 무료 한도의 약 1.5%다.
- 인증 확인(`tokeninfo`)은 계정 요청마다 1회 그대로 한다.

---

## 5. 화면 동작

### 5.1 로그인 전과 뒤

- 로그인 전(공개·비공개 구역 모두): 계정 경로를 **부르지 않는다**. 지금처럼 이 기기 키를 읽고 쓴다. 표시 「이 기기에만」.
- 로그인 뒤: `GET /private/data` 1회 → 즐겨찾기·최근 검색을 읽는다. 나머지 종류는 그 기능을 처음 열 때 읽는다. 고친 것은 계정에만 쓰고 기기 사본은 바꾸지 않는다(로그아웃하면 기기 사본이 다시 보인다). 표시 「이 계정에 저장」.
- 계정에도 없고 입력도 없으면 개발자 기본값을 쓰고 「기본값」이라고 보인다(QGV 공식 기본값 등). 보유·즐겨찾기는 지어내지 않고 「없음」이다(`FRONTEND_DATA_CONTRACT.md:307`).
- 토큰은 지금처럼 메모리에만(`kis-private.js:7`). 새로 고침하면 로그인 전 상태로 돌아간다. 토큰이 만료되어 저장이 403이면 고친 것은 메모리에 두고 「저장 안 됨 · 다시 로그인」을 보인다. 다시 로그인하면 같은 `base_version`으로 다시 쓴다(충돌 규칙 적용).
- 로그인 중 새 고침이 413(종류별·합계 상한)으로 거절되면 그 고침은 **어디에도 저장되지 않았다**. 기기 사본은 바꾸지 않았으므로(위) 「이 기기에만 남습니다」라고 쓰지 않는다. 고친 것은 메모리에 두고 「저장 안 됨 · 계정 한도 초과」와 단추 둘을 보인다: 「이 기기에 저장」(누를 때만 그 종류의 기기 키에 쓴다. 기기 사본을 덮는다고 먼저 알린다. 뒤 표시는 「이 기기에만」) / 「취소」(고침 버림). 기기에 쓴 뒤에는 기존 파일 백업(5.5)으로 내보낼 수 있다. 저장 안 된 고침이 메모리에 있는 동안 새로 고침·닫기 전에 브라우저 확인 창(`beforeunload`)을 띄운다. 토큰 만료 403·503도 고침이 메모리에만 있으므로 같은 확인 창을 띄운다.
- 탭이 다시 보일 때 목록을 1회 읽어(60초에 한 번까지) 다른 기기에서 바뀐 종류를 알린다.
- 연결 끊김 스위치: `app-config.js`의 `accountStorage: false`(기본). 끄면 로그인해도 계정 경로를 부르지 않고 기기 동작만 한다.

### 5.2 처음 로그인 — 묻기

- 종류마다 비교한다: 기기 사본이 있고, 계정 사본과 내용(sha256)이 다르고, 이 기기에서 그 종류를 아직 정하지 않았으면 묻는다. 한 창에 종류별 한 줄로 묻는다.
  - 「계정으로 올리기」: `PUT base_version=<계정 버전>`. 계정 사본을 기기 것으로 바꾼다.
  - 「계정 것 쓰기」: 이번 로그인은 계정 사본을 쓴다. 기기 사본은 그대로 둔다.
  - 「나중에」: 아무것도 쓰지 않는다. 이번에는 계정 사본을 보이고, 다음 로그인 때 다시 묻는다.
- 같은 내용이면 묻지 않는다. 계정이 비고 기기만 있으면 「계정으로 올리기」·「올리지 않음」 둘로 묻는다. 기기가 비면 묻지 않는다.
- 이 기기의 답은 `investment.web.v1.account-sync`에 종류별 `{decided_sha256}`(기기 사본 해시)로 남긴다. 이메일·계정 해시는 남기지 않는다. 기기 사본이 로그아웃 중에 바뀌면 해시가 달라져 다시 묻는다.

### 5.3 충돌

- 409를 받으면 「다른 기기에서 먼저 바뀌었습니다 (계정 v<n>, <바뀐 때>)」 창: 「계정 것 쓰기」(내 고침 버림) / 「내 것으로 덮기」(`base_version=n`으로 다시 PUT) / 「취소」(고침은 메모리에 둠). 자동 합치기는 하지 않는다(11절 Q4).

### 5.4 문구

| 상태 | 문구 |
|---|---|
| 로그인 뒤 저장됨 | 「이 계정에 저장」 |
| 로그인 전 | 「이 기기에만」 |
| 입력 없음 | 「기본값」 |
| 저장 중 / 실패 | 「저장 중…」 / 「저장 안 됨 · 다시 시도」 |
| 한도 초과 — 기기 자료 올리기 실패 | 「계정 한도를 넘어 이 기기에만 남습니다」(기기 자료 그대로) |
| 한도 초과 — 로그인 중 새 고침 | 「저장 안 됨 · 계정 한도 초과」 + 「이 기기에 저장」 / 「취소」 |

### 5.5 백업·복원

- 파일 백업(`device-backup.js`)은 그대로 둔다. 내려받기는 **이 기기 사본**만 담고, 로그인 중이면 「이 기기 자료만 백업합니다」라고 쓴다.
- 복원은 지금처럼 기기에 쓴다. 로그인 중이면 그 뒤 「계정으로도 올릴까요?」를 묻고, 예면 종류별로 `PUT base_version=<계정 버전>`(충돌 규칙 적용).
- 즐겨찾기·최근 검색·프롬프트 사본을 백업에 넣는 것(백업 /6)은 1단계 기기 저장 작업이다. 경계 변화가 없어 이 승인 목록에 넣지 않는다.

---

## 6. 보유 장부 — 계정용 새 판과 변환 (Codex 검토 대상)

### 6.1 지금 형식 [확인]

- `device-actual-holdings/1`(`device-actual.js:8`). 검증 `validate`(`:92-117`): 최상위 키 12개 정확히(`:94`), `kind:'ACTUAL'`, `ownership:'USER_DEVICE_ONLY'`, `version` 정수 ≥1(`:95`), `owner:{role:'USER', storage:'USER_DEVICE_ONLY'}`(`:97-98`), 공개 카탈로그의 네 계보 칸이 같아야 함(`:99`), 테마마다 행 `{security_reference, quantity, average_cost, currency}`(`:109`), 같은 종목 두 번이면 거절(`:112`), 수량·평균 단가는 10진 문자열(`:13`, `:65`). `DeviceMarket.validateActual`의 `envelope`도 같은 소유 값을 요구한다(`device-market.js:85-94`).
- `device-actual-holdings/2`는 **이미 쓰인 이름**이다: 시세(`market_data`)를 함께 담은 옛 백업 파일(`device-market.js:8`, `:255`; 시험 `tools/device_market_node_test.js:228-248`).
- 공개 빌드 차단: 스키마 `device-actual-holdings/` 접두(`device_actual_catalog.py:36`, `autonomy_gate_a_guard.py:146`, `pages_artifact_guard.py:582-583`), 소유 `USER_DEVICE_ONLY`(`autonomy_gate_a_guard.py:148`), 키 묶음 `{quantity, average_cost, currency}`(`device_actual_catalog.py:38`).

### 6.2 새 판: `account-actual-holdings/1` (권장)

- `device-actual-holdings/2`를 쓰지 않는 이유: 그 이름은 옛 백업 판독기(`device-market.js:255`)가 「시세 있는 백업」으로 받는다. 같은 이름이면 옛 코드가 오해할 수 있다. 새 접두면 옛 판독기는 스키마 비교(`device-actual.js:95`, `device-market.js:86`)에서 `INVALID`로 깨끗하게 거절하고, 백업 복원은 `parse`(`device-backup.js:43-48`)의 `validateActual` 단계에서 실패해 아무것도 쓰지 않는다(복원 전 검증).
- 칸(바이트 호환은 `themes`와 네 계보 칸):

| 칸 | 기기 /1 | 계정 /1 |
|---|---|---|
| `schema` | `device-actual-holdings/1` | `account-actual-holdings/1` |
| `version` | 기기 증가 번호 | **계정 버전 = 3.5절 버전**. PUT의 본문 `version`은 `base_version + 1`이어야 함(DO가 확인) |
| `kind` | `ACTUAL` | `ACTUAL` (같음) |
| `ownership` | `USER_DEVICE_ONLY` | `USER_ACCOUNT_PRIVATE` |
| `owner` | `{role:'USER', storage:'USER_DEVICE_ONLY'}` | `{role:'USER', storage:'USER_ACCOUNT_PRIVATE'}` |
| `effective_at`, `available_at` | ISO 시각 | 같은 뜻, 같은 모양 |
| `target_root_version/sha256`, `identity_map_version/sha256` | 카탈로그와 같아야 함 | 그대로 복사, 같은 규칙 |
| `themes[].holdings[]` | 4칸 행 | **바이트 그대로 복사** |
| `rows_sha256` | 없음 | `themes`의 정규 JSON sha256(멱등 비교용, DO가 다시 계산해 대조) |

- `average_cost`는 사용자가 적은 매입 단가다. 시세가 아니다. 시세·환율·평가액·비중·점수 칸은 없다(있으면 400).
- 공개 빌드 차단 확장: 세 가드에 `account-actual-holdings/` 접두와 `USER_ACCOUNT_PRIVATE`를 더한다(좁히는 변경, 10절 3).

### 6.3 변환

- 올리기(「계정으로 올리기」, 기기 → 계정): 기기 사본을 `DeviceActual.validate`(`device-actual.js:751` 공개 함수)로 먼저 검증 → 실패면 올리지 않고 「기기 장부를 읽을 수 없음」. 통과하면 `schema`·`ownership`·`owner`를 바꾸고, `version = 계정 버전 + 1`(계정이 비었으면 1), `themes`와 계보 칸은 그대로, `rows_sha256` 계산. **`effective_at`(보유 기준일)과 `available_at`(그 장부를 안 시각)은 바꾸지 않는다** (Codex #671 판정 차단 2 반영). 올린 시각은 계정 쪽 `updated_at`(3.4)에만 남는다. 이유: 지금 화면은 Holdings 탭 사본과 저장 장부 가운데 기준일이 늦은 것, 같은 날이면 늦게 안 것(`read_at` 대 `available_at`)을 고른다(`device-actual.js:328-347`). 올릴 때 `available_at`을 지금으로 바꾸면, 그 사이 Holdings 탭으로 같은 날짜를 정정한 사본보다 옛 기기 장부가 이겨 정정이 사라진다. IndexedDB의 `market`·`api-settings`·`google-sheet-settings`는 읽지 않는다.
- 멱등: 계정의 `rows_sha256`, 계보 칸, `effective_at`, `available_at`이 **모두** 같을 때만 쓰지 않는다(「이미 같음」). 행이 같아도 두 시각 중 하나가 다르면 새 장부로 보고 올린다(Holdings 탭과의 우선순위가 이 두 시각으로 정해지므로, Codex #671 지적). 같은 올리기를 두 번 눌러도 두 번째는 409 또는 「이미 같음」이고, 데이터는 한 벌이다.
- 거절: 계보 칸이 지금 공개 카탈로그와 다름(`INCOMPATIBLE`), 같은 종목 두 행, 수량이 10진 문자열이 아님(NA 포함) → 올리지 않는다. 고쳐서 넣지 않는다.
- 내리기(「계정 것 쓰기」): 기본은 기기에 **쓰지 않는다**(로그인 중 메모리에서 계정 사본을 쓴다). 화면은 계정 사본을 역변환(`schema`/`ownership`/`owner`를 기기 값으로, `rows_sha256` 제거)한 메모리 객체를 `DeviceActual.validate`로 검증해 쓴다. 기기에 내려 저장하는 것은 「이 기기에도 저장」 단추를 누를 때만 한다. 기존 `restoreHoldings`(`device-actual.js:698-707`)는 쓰지 않는다: 그 안의 `prepareImport`(`:136-141`)가 `available_at`을 지금으로 바꿔, 같은 날 더 늦게 읽은 Holdings 탭 정정을 덮기 때문이다(Codex #671 지적). 새 함수 `storeAccountCopy`(같은 파일, 공개 함수 하나 추가)를 둔다: 역변환한 사본을 `validate`로 검증하고, 기기 `version`만 `max(사본, 기기 + 1)`로 올리며, `effective_at`·`available_at`·`themes`·계보 칸은 바이트 그대로 둔 채 같은 키(`KEY`)에 쓴다. 기존 `restoreHoldings`와 `prepareImport`는 바꾸지 않는다.
- 계산 경로 (Codex #671 지적 1 반영): 지금 `ramView(view, catalog)`(`device-actual.js:708-716`)는 IndexedDB에서 장부를 다시 읽고 `effectiveSnapshot`으로 기기 장부나 Holdings 탭 사본을 고른다. 계정 사본을 받는 인자가 없다. 그대로 쓰면 계정 행을 보이면서 비중·가중점수는 기기 장부 기준이 되거나 `NO_ACTUAL`이 된다.
  - 그래서 `ramView`에 선택 인자 `{snapshot}`을 더한다. 주어지면 장부 키(`KEY`)만 읽지 않고, 주어진 사본을 검증(`validate`)한 뒤 **기기 장부 자리에 넣어 `effectiveSnapshot(view, catalog, 계정 사본)`을 그대로 거친다**. 그래서 Holdings 탭에서 더 늦은 기준일로, 또는 같은 날 더 늦게 정정한 사본은 기기 장부일 때와 똑같이 계정 사본을 이긴다(Codex #671 판정 차단 2 반영. 처음 판의 「`effectiveSnapshot`을 거치지 않음」은 이 정정을 무시했다). 시세 키(`MARKET_KEY`)와 RAM 덮개는 지금처럼 읽는다. 인자가 없으면 동작은 지금과 바이트 단위로 같다.
  - 로그인 중이고 계정 사본을 쓰는 동안 화면은 항상 역변환한 계정 사본을 이 인자로 넘긴다. 기기에는 쓰지 않는다. 로그아웃하면 인자 없이 부른다(기기 장부).
  - 평가는 지금과 같은 `DeviceMarket.valuation`(`device-market.js:192-243`, 환율로 KRW 평가액·분모·비중 계산)이 한다. 변환이 `themes`를 바이트 그대로 두므로 같은 시세·환율 입력이면 같은 결과다.

### 6.4 같음 시험 (저장→읽기, 백업→복원)

- 기준 규칙 [확인]: 분모는 화면이 실제로 쓰는 환산 평가 `DeviceMarket.valuation`(`device-market.js:192-243`, `ramView`가 `:716`에서 부름)의 `total`이다. 시세와 (KRW가 아니면) 환율이 모두 있을 때 KRW로 환산한 평가액의 합이다(시세나 환율이 하나라도 없으면 값 없음과 사유). `DeviceActual.valuation`(`device-actual.js:142-180`)은 환율을 받지 않아 여러 통화면 `FX_NOT_AVAILABLE`이 되므로 기준으로 쓰지 않는다(Codex #671 지적 2 반영). 비중 0 행은 건너뛴다(`device_portfolio_weights.mjs:97`). **점수가 없는 보유는 분모에서 빠지지 않는다**: 비중은 남고 그 축의 가중 점수는 `null`, `covered_weight`·`missing_weight`로 나눠 준다(`:45-62`, `docs/research/screen_phase0/DEVICE_PORTFOLIO.md:5-8`). 입력·그룹 단계에서 반올림하지 않는다(같은 문서 8줄). 요구 문구의 「점수 없는 보유는 분모에서 제외」는 이 기존 규칙과 다르다 → 기존 규칙을 따르고 11절 Q9로 묻는다.
- 합성 자료만: 합성 카탈로그(테마 2, 종목 3), 합성 시세·환율은 RAM 덮개로 고정, 합성 운영 팩(`DEVICE_PORTFOLIO.md:9`의 비중 25·50·25%, 종합 10·20·90 → 전체 35).
- 비교(전과 후):
  1. 행: 테마별 행 수, 각 행의 네 칸 문자열이 `===`로 같음, 키 순서까지 정규 JSON이 같음.
  2. 분모: `ramView`(계정 경로는 `{snapshot}` 인자)와 그 안의 `DeviceMarket.valuation(...)`의 `total`과 행별 `market_value`·`weight`가 `===`로 같음(상태 `NOT_AVAILABLE`이면 같은 `reason`). 전후 모두 `null`이라서 통과하는 경우만으로 끝내지 않는다. 아래 다중 통화 완비 경우에서 유효한 분모가 있어야 한다.
  3. 비중·가중 점수: `devicePortfolioWeights` 결과의 `weight`, 축별 `value`·`covered_weight`·`missing_weight`가 `===`로 같음(반올림 없음). 화면 표시 문자열은 포트폴리오 화면(3단계)의 서식 함수가 생기면 그 출력도 같음.
- 경우: 빈 장부(`themes` 모두 빈 행) → 둘 다 `NOT_AVAILABLE`·같은 사유; 수량 `"0"` 행 → 분모에 0으로 남고 비중 0이라 가중에서 빠짐, 전후 같음; NA 수량 → 올리기·복원 모두 거절, 계정·기기 변화 0; 같은 종목 두 행 → 거절(`:112`); 점수 없는 보유 → 위 기준대로 `null`과 `missing_weight` 전후 같음; 운영 명부 밖·모호한 기호 → 분모에 남음(`DEVICE_PORTFOLIO.md:6`), 전후 같음.
- 추가 경우 (Codex #671 지적 반영):
  - 다중 통화 완비: KRW·USD·JPY 보유, 합성 시세와 합성 환율이 모두 있음 → 분모가 `null`이 아니고, 행별 비중과 축별 가중점수가 전후 `===`로 같음.
  - 계정·기기 장부가 다름: 기기 장부(합성 A)와 계정 장부(합성 B, 행 수와 종목이 다름)를 함께 둔다. 로그인 중 「계정 것 쓰기」 → `ramView(view, catalog, {snapshot:B'})`의 행·분모·비중·가중점수가 B만으로 계산한 기대값과 같고, A의 값이 섞이지 않음. `NO_ACTUAL`이 나오지 않음. IndexedDB의 A는 바이트 그대로임.
  - 인자 없는 `ramView`의 결과가 변경 전과 같음(기존 시험 그대로 통과).
  - 보유 기준일과 정정 (Codex #671 판정 차단 2): 기기 장부(기준일 D, `available_at` T0)를 시각 T2에 계정으로 올린다. 그 사이 T1(T0<T1<T2)에 Holdings 탭으로 같은 날 D의 정정 사본을 읽었다. → 올리기 전(기기)과 뒤(계정) 모두 `effective.source === 'HOLDINGS_TAB'`이고 행·분모·비중·가중점수가 정정 사본 기준으로 같음. 계정 사본의 `effective_at`·`available_at`이 기기 사본과 바이트 그대로임.
  - 더 늦은 기준일의 Holdings 탭 사본(D+1) → 전후 모두 탭 사본이 이김. 더 이른 기준일(D−1) → 전후 모두 계정·기기 장부가 이김. 표시 「기준일」(`as_of`, `:749`)이 전후 같음.
  - 로그인 중 계정 사본을 직접 고치면(행 수정) 새 `available_at`은 고친 시각, `effective_at`은 사용자가 정한 기준일이다. 이 규칙은 기기 장부 고치기와 같다.
- 경로: (a) 기기 → 올리기 → 계정 읽기 → 역변환; (b) 기기 → 백업 /4·/5 → 복원; (c) 계정 → 「이 기기에도 저장」(`storeAccountCopy`) → 기기 읽기. 셋 다 위 세 비교를 통과해야 한다.
- 기준일·정정 시험(위 「보유 기준일과 정정」 세 경우)은 (a)와 (c)에 적용한다. (c)에서는 저장 뒤 기기 사본의 `effective_at`·`available_at`이 계정 사본과 바이트 그대로이고, 같은 날 더 늦게 읽은 Holdings 탭 정정이 저장 전후 모두 이긴다. (b) 파일 복원은 지금 규칙(복원한 시각을 `available_at`으로 삼음, `prepareImport`)을 바꾸지 않는다. 이 설계가 바꾸는 경로가 아니므로 정정 시험에서 뺀다. 바꾸려면 따로 정한다.
- 멱등 시험: 행·계보가 같고 `effective_at`이나 `available_at`만 다른 기기 장부를 올리면 「이미 같음」이 아니라 새 버전으로 쓰이고, 계정 사본의 두 시각이 기기 것과 같아진다. 네 값이 모두 같으면 쓰지 않는다.

---

## 7. CSP·가드 변경

- CSP: **추가 변경 없음.** 계정 경로는 같은 Worker 출처다. 새 화면은 묶음 A가 승인한 CSP(Worker 주소 포함)를 그대로 쓰고, 옛 화면(`app.html`)은 이 경로를 부르지 않는다. 묶음 A CSP가 아직 반영되지 않았다면 그것이 먼저다.
- 가드(Pages):
  1. 경로 이름을 `/private/data`로 둔 이유: 지금 규칙 `PRIVATE_PATH_CODE`(`pages_artifact_guard.py:406`)가 `/private/`를 이미 잡는다. 그래서 예외 파일 밖의 공개 코드는 이 경로를 쓸 수 없다(가드 수정 없이 막힘).
  2. `PAGES_PRIVATE_EXCEPTIONS['kis-private.js']`(`:432-438`)의 `paths`에 `'/private/data'` 하나를 더하고 새 해시로 다시 고정. 전송 함수는 `kis-private.js`에 두고 동기화 논리는 `app-scope.js`에 둔다(경로 이름은 쓰지 않음). Pages 파일 수 변화 0.
  3. 공개 빌드 차단에 `account-actual-holdings/`·`USER_ACCOUNT_PRIVATE` 추가(6.2, 좁히는 변경).
  4. `tests/test_private_boundary_static.py`의 경로 고정 목록 갱신.
- Worker 시험 고정: `worker.test.mjs:631-641`에 `ACCOUNT_STORE`·`AccountStore`·`v2` 확인 추가. `:630`의 `KV|R2|D1`·`console.` 금지는 그대로.
- 배포 확인: `deploy_private_history_worker.py verify`에 익명 `GET /private/data` → 403 `AUTH_FORBIDDEN` 확인 하나 추가.

---

## 8. 되돌리기와 지우기

- 배포 전 지금 Worker 버전 ID를 기록한다(DC-109와 같음).
- 1순위: 화면 스위치 `accountStorage: false` → 계정 경로 호출 0, 기기 동작은 그대로. 계정 자료는 남는다.
- 2순위: 경로만 닫는 Worker 배포(`/private/data*` → `ROUTE_NOT_FOUND`). `AccountStore` 클래스와 바인딩은 남긴다. Cloudflare 버전 되돌리기(Rollbacks) 문서: 「Rollbacks cannot cross a lifecycle change」 — DO 클래스 내보내기·이전(migration)이 바뀐 배포를 건너 그 앞 버전으로 되돌릴 수 없다 [확인: Cloudflare 문서, 12/5 확인]. `v2` 이전이 그런 변경이므로 이 배포 뒤에는 버전 되돌리기가 막힌다. 그래서 「경로 닫기」 배포를 기본 되돌리기 방법으로 둔다.
- 종류 하나 지우기: 화면의 「계정에서 지우기」 → `PUT body:null`(본문 삭제, 버전 흔적만).
- 모두 지우기: 여섯 종류를 차례로 지운다. 저장소 자체를 없애는 `deleted_classes = ["AccountStore"]` 이전은 되돌릴 수 없으므로 따로 오너 승인을 받는다.

---

## 9. 명세 v7에서 고칠 문구

| 절 | 지금 문구 | 고칠 문구 |
|---|---|---|
| 3.4 | 모두 이 기기에만 저장하고 1단계의 기기 자료 저장·백업에 포함한다. | 로그인하면 이 계정에, 로그인하지 않으면 이 기기에만 저장한다. 1단계의 「계정 저장(로그인) + 기기 저장(비로그인) + 백업」에 포함한다. |
| 5.2 | 「보유 종목만」은 이 기기의 보유 장부를 쓰고 두 구역 모두에서 쓸 수 있다. 장부가 이번 방문에서 이미 열려 있을 때만 쓸 수 있다. | 「보유 종목만」은 로그인하면 이 계정의 보유 장부를, 아니면 이 기기의 보유 장부를 쓰고 두 구역 모두에서 쓸 수 있다. 장부가 이번 방문에서 이미 열려 있을 때만 쓸 수 있다. |
| 5.3 | 내 설정은 비공식이다. 이 기기에만 저장하고, | 내 설정은 비공식이다. 로그인하면 이 계정에, 아니면 이 기기에만 저장하고, |
| 5.3 | 내 설정은 지금처럼 기기에 하나만 둔다(공통 기준의 설정). | 내 설정은 저장 위치(계정 또는 기기)마다 하나만 둔다(공통 기준의 설정). |
| 5.5 | 내 판단: … 이 기기에만 저장하고 보라 점선으로 구분한다. | 내 판단: … 로그인하면 이 계정에, 아니면 이 기기에만 저장하고 보라 점선으로 구분한다. |
| 5.7 | 보유 장부는 이 기기의 것을 쓰고, | 보유 장부는 로그인하면 이 계정의 것, 아니면 이 기기의 것을 쓰고, |
| 5.8 | 내 사본은 이 기기에만 저장한다. | 내 사본은 로그인하면 이 계정에, 아니면 이 기기에만 저장한다. |
| 6 | 공개로 들어올 때 KIS 요청이 생기면 안 된다. | (뒤에 더함) 로그인 전에는 계정 자료 경로도 부르지 않는다. |
| 9.1-1 | Worker는 인증하고 미리 만든 파일을 전달하는 일만 한다. 요청마다 집계하지 않는다. | (뒤에 더함) 예외로 계정 자료 경로는 정해진 모양의 개인 자료를 계정별로 저장하고 돌려준다. 집계하지 않는다. |
| 9.1-2 | 인증된 읽기는 1분 12회, 최소 5초 간격이다. | KIS·팩 읽기는 1분 12회, 최소 5초 간격이다. 계정 자료 경로는 따로 센다(읽기 1분 30회, 쓰기 1분 20회·1초 간격·하루 500회). |
| 9.3 | (저장 문구 없음) | 고칠 것 없음. 이 결정의 Worker 문구는 9.1에서 고친다. |
| 10 표 1단계 | 기기 자료(보유 장부, 내 설정, 내 판단)의 저장과 백업·복원 | 개인 자료(즐겨찾기, 최근 검색, 보유 장부, 내 설정, 내 판단, 프롬프트 내 사본)의 계정 저장(로그인) + 기기 저장(비로그인) + 백업·복원. 차트 노트는 이 기기에만(Q14 결정 전). 시작 조건에 「계정 저장은 Worker 경로 배포 뒤」 |
| 13 | — | 47 · 12/5 · 개인 자료는 로그인 계정별로 비공개 Worker에 저장, 비로그인은 이 기기에만, 처음 로그인 때 묻기, 버전 충돌은 사용자가 고름 |

- 함께 고칠 다른 문서: `FRONTEND_DATA_CONTRACT.md:309-311` 「계정 층이 없다」 → 이 설계를 가리키게.

---

## 10. 승인 요청 (한 번에)

1. **새 비공개 Worker 경로**: `GET /private/data`, `GET /private/data/<kind>`, `PUT /private/data/<kind>`(kind 6개 고정, 차트 노트 제외 — Q14), 이 경로에서만 사전 요청 `GET, PUT` + 헤더 `Authorization, Content-Type`. 인증·허용 이메일·출처 검사 불변. 되돌리기: 8절.
2. **저장소 바인딩**: SQLite DO `AccountStore`, 바인딩 `ACCOUNT_STORE`, 이전 태그 `v2`(무료, 새 Secret·토큰 권한 없음). 계정 경로 전용 예산(4절).
3. **가드**: `kis-private.js` 예외 경로에 `'/private/data'` 추가와 재고정; 보유 공개 차단에 `account-actual-holdings/`·`USER_ACCOUNT_PRIVATE` 추가(좁힘). CSP 변경 없음(묶음 A 값 그대로).
4. **배포**: 수동 워크플로로 배포, 직전 버전 ID 기록, 익명 확인에 `/private/data` 추가. 화면 스위치는 배포·시험 뒤 켠다.
5. **명세 문구**: 9절 표대로 v8에 반영.

요청하지 않는 것: `/kis/*`·`/history`·기존 제한기 변경, 허용 이메일 변경, 옛 화면 변경, 가격·KIS 값 저장, 저장소 삭제 이전(따로 승인), 유료 기능.

---

## 11. 열린 질문과 권장 답

| # | 질문 | 권장 | 이유 |
|---|---|---|---|
| 1 | 저장소 종류 | SQLite DO | 강한 일관, 이미 쓰는 방식, 토큰·시험 고정 변화 최소 |
| 2 | 버전을 `If-Match`로? 본문으로? | 본문 `base_version` | CORS 허용 헤더 최소, 엄격 JSON 안에서 검사 |
| 3 | `DELETE` 메서드 | 만들지 않음(`body:null`) | 메서드·사전 요청 규칙 최소 |
| 4 | 충돌 때 자동 합치기 | 하지 않음(고르기만) | 오너 결정 4, 목록 합치기는 나중에 |
| 5 | 종류별 상한(3.3) | 표 값으로 시작, 첫 실측 뒤 조정 | 무료 CPU·행 크기 여유 |
| 6 | 로그인 중 고침을 기기에도 쓸지 | 쓰지 않음. 예외: 계정 저장이 413으로 거절된 뒤 사용자가 「이 기기에 저장」을 누를 때만(5.1) | 두 사본이 섞이지 않게, 「이 계정에 저장」 문구와 맞음. 저장 안 된 고침이 조용히 사라지지 않게 |
| 7 | 이메일 해시에 비밀 소금 | 넣지 않음 | 해시는 Worker 밖으로 나가지 않음, 새 Secret 불필요 |
| 8 | 보유 장부 새 판 이름 | `account-actual-holdings/1` | `/2`는 시세 포함 옛 백업 이름이라 충돌 |
| 9 | 점수 없는 보유를 분모에서 뺄지 | 빼지 않음(기존 규칙: 분모 유지, 축 점수 `null`) | `device_portfolio_weights.mjs:45-62`, 바꾸려면 Codex 계약 개정 |
| 10 | 「계정 것 쓰기」 때 기기에 내려 저장 | 기본은 안 함, 「이 기기에도 저장」 단추로만 | 묻지 않고 덮지 않음 |
| 11 | 계정 사본 파일 내려받기 | 1단계는 안 함, 기기 백업만 | 기존 백업 유지, 경계 최소 |
| 12 | 프롬프트 ★(사본 아님) | 대상 아님, 기기에만 | 오너 목록에 없음 |
| 13 | Cloudflare 화면에서 DO 내용 보기 | 계정 관리자만 볼 수 있음을 알림 | 무료 한도는 2절에 확인함. 대시보드에서 DO 내용이 보이는 방식은 확인 필요(배포 뒤 오너 화면에서) |
| 14 | 차트 노트를 계정에 저장할지 | **1단계는 저장하지 않음(이 기기에만, 파일 백업 유지)** | 노트 좌표가 KIS 종가와 같을 수 있어 「가격과 KIS 값은 저장하지 않는다」와 2026-10-20 저장 정책 6항(이 브라우저에만)에 걸린다(3.3). 오너가 계정 저장을 고르면 정확한 칸 검사로 `chart-notes`를 다시 넣는다 |

### 11.1 시험 계획

- Worker(`worker/tests/account-store.test.mjs`, 합성 이메일·본문): 인증 없음·다른 이메일 403; 출처 다름 403; kind 허용 목록 밖 404; 질의·조각 400; 남는 키·빠진 키·가격 키 400; 종류별·합계 상한 413; `Content-Type` 다름 415; 버전 맞으면 +1, 다르면 409와 `current`; 같은 내용 재전송 멱등; 지우기 뒤 옛 버전 쓰기 409; 예산 초과 429; 사전 요청 허용 조합만 204; 소스에 `console.`·`KV|R2|D1` 없음; 응답·오류에 이메일·해시·본문 일부 없음; `/kis/*` 제한기 호출 0(계정 요청이 `HistoryRateLimiter`를 부르지 않음).
- 보유(6.4): 세 경로 × 세 비교 × 여섯 경우; 옛 판독기가 새 판을 `INVALID`/`BACKUP_INVALID`로 거절하고 아무것도 쓰지 않음; 공개 빌드 차단 세 곳이 새 접두·소유 값을 잡음.
- 브라우저(합성 Worker 흉내): 로그인 전 두 구역에서 `/private/data` 요청 0; 로그인 뒤 첫 화면 요청 2회 이내; 처음 로그인 창의 세 경우(같음·계정 빔·다름)와 답 기록; 충돌 창 세 단추; 토큰 만료 때 메모리 유지; 로그인 중 새 고침 413 → 「저장 안 됨 · 계정 한도 초과」, 기기 키 쓰기 0, 「이 기기에 저장」을 누른 뒤에만 기기 키 1회 쓰기, 저장 안 된 고침이 있는 동안 `beforeunload` 등록·저장되면 해제; 기기 자료 올리기 413은 「이 기기에만 남습니다」와 기기 자료 그대로; 스위치 끄면 요청 0; 문구 여섯 가지.
- 가드: `kis-private.js` 밖 파일의 `/private/data` 거절; 새 해시 고정; 정적 경계 시험 목록.
- 배포 뒤 1회: 익명 확인, 오너가 폰에서 저장·다른 기기 충돌 확인, CPU 실측 기록.

### 11.2 구현 순서 (승인 뒤)

1. Codex: `account-actual-holdings/1` 계약과 6.4 같음 시험(합성).
2. Main: Worker 경로·DO·시험 → 배포(버전 기록, 오너 Approve).
3. Main: 가드 예외·차단 확장, `kis-private.js` 전송 함수와 그 계약(#437에 알림). 자문 세션(DC-116): `web_app_scope/`의 동기화·묻기 창·충돌 창·문구(스위치 꺼짐으로 병합, Main이 3시간 확인에서 병합).
4. 시험 통과 뒤 스위치 켬. 각 PR은 검토 0건 + 모든 검사 통과 뒤 병합(DC-101).

---

## 12. 구현 메모 (11.2의 2단계 Worker, 12/5)

- 브랜치 `claude/account-store-worker`: `implementation/worker/src/index.js`(경로·`AccountStore`), `wrangler.toml`(`ACCOUNT_STORE`, 이전 `v2`), 시험 `worker/tests/account-store.test.mjs`, 배포 익명 확인에 `GET /private/data`. 배포하지 않았다.
- 보유 장부 쓰기는 닫아 둔다(Codex #673 판정). Worker는 `PUT /private/data/holdings`를 405 `METHOD_NOT_ALLOWED`로 거절하고 그 사전 요청도 거절한다. 읽기는 열려 있다(버전 0, 본문 없음). `account-actual-holdings/1` 계약(행 해시 재계산, 카탈로그·계보 대조, 두 시각 순서)이 쓰기 전에 같은 규칙으로 검사되고, 거절 때 기존 버전·사본이 보존되는 시험이 생기면 그 PR에서 연다. DO의 보유 장부 바깥 형식 검사는 그대로 둔다.
- 429 응답에는 `Access-Control-Expose-Headers: Retry-After`를 붙인다. 브라우저 화면이 대기 시간을 읽게 하기 위해서다.
- 설계와 다르게 둔 것: (1) 보유 장부의 `rows_sha256`은 형식(64자리 16진)만 본다. 「정규 JSON」의 정확한 정의는 Codex의 `account-actual-holdings/1` 계약이 정하므로, 다시 계산해 대조하는 것은 그 계약과 함께 넣는다. 카탈로그 소속·계보 값 일치·`security_reference` 안쪽 키·시각 순서도 같은 이유로 화면(`DeviceActual.validate`)과 그 계약에 둔다. (2) 쓰기 예산은 DO에 닿은 PUT을 모두 센다(400·409·413 포함). 같은 트랜잭션에서 세고 결정한다. (3) 종류별 상한의 합(964 KiB)이 계정 합계(1.5 MiB)보다 작아 지금은 합계 413이 나올 수 없다. 상한을 늘릴 때를 위한 안전장치로 두고, 시험은 작은 합계로 확인한다.

