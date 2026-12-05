# 묶음 A — 새 화면 1~2단계의 비공개 Worker 경로 · CSP · Pages 파일 수 (오너 승인 요청)

- 작성: Main, 2026-12-04. 오너 12/4 지시(「A와 F를 합쳐 1~2단계에 필요한 비공개 Worker 경로 전체를 한 번에 설계·요청」, 「B는 KIS 키를 쓰지 않는 별도 계산」, 「1~3단계 공개 파일 수를 세어 한도 상향이 필요하면 A와 함께」)에 따른 설계. 이 문서는 설계만 담고 코드·Worker·워크플로는 바꾸지 않는다. 승인 뒤 구현은 항목별 PR로 나눈다.
- 기준: 공개 저장소 기본 브랜치 `d459ea10`(화면 명세 v6 병합) + PR-C #648(`69f1a8ed`, 0단계 미리보기 게시), 명세 `implementation/docs/frontend_v2/SCREEN_SPEC_20261129.md`(v6), 비공개 저장소는 REST 목록·워크플로 파일만 읽음(값·종목·가격은 읽거나 적지 않음).
- 표시: **[확인]** 코드·파일에서 직접 확인한 사실, **[가정]** 추정이나 제안.

---

## 1. 현재 상태

### 1.1 Worker `private-investment-history` (`implementation/worker/src/index.js`, `wrangler.toml`) [확인]

공통 규칙(모든 경로):
- `Origin`이 정확히 `https://kco994553-star.github.io`가 아니면 `ORIGIN_FORBIDDEN` 403. 메서드는 `GET`, `OPTIONS`(사전 요청: `Authorization` 헤더만 허용)만.
- 인증: `Authorization: Bearer <구글 access token>` → `https://oauth2.googleapis.com/tokeninfo`로 확인, `aud == GOOGLE_CLIENT_ID`, `email == ALLOWED_EMAIL`, `email_verified`. 실패는 `AUTH_FORBIDDEN` 403.
- 속도 제한: Durable Object `HistoryRateLimiter` 하나(`idFromName('history-owner-v1')`)를 **세 경로가 함께** 쓴다. `REQUESTS_PER_MINUTE = "12"`(12 초과 설정은 거절), `MIN_SPACING_MS = 5000`, 동시에 한 요청만(lease 15 s). 초과는 `RATE_LIMITED` 429 + `Retry-After`.
- 응답 헤더: `Cache-Control: private, no-store, max-age=0`, `Vary: Origin`. 상류 요청은 모두 `cache: 'no-store'`, 리다이렉트 거부(자산 302 하나만 예외). 상류 기한 10 s.
- 그 밖의 경로는 `ROUTE_NOT_FOUND` 404. 옛 `/kis/chart`, `/kis/analysis`, `/kis/technical`, `/kis/qgv`는 2026-11-26에 제거됨.

| 메서드 · 경로 | 질의 | 하는 일 · 내주는 것 | 상류 읽기 |
|---|---|---|---|
| `GET /history` | `?symbol=<허용 목록>&range=<1mo…5y>` 정확히 | Yahoo 일봉을 정규화한 `private-history/1`(옛 화면의 기기 가격, Tiingo·KRX 대체). **미리 만든 파일이 아니라 요청마다 외부 시세를 가져오는 옛 경로** | Yahoo 1회(+대체) |
| `GET /kis/status` | 없음 | 비공개 저장소 `data` 브랜치 `status/private-area.json`을 읽어 읽기 토큰 만료 상태만 `kis-status/1`로 답함 | GitHub contents 1회 |
| `GET /kis/stock` | `?symbol=<^[A-Z][A-Z0-9-]{0,9}$>` | 한 종목의 `kis-stock-view/1`(17열 일봉: OHLCV + 지표 열, `latest.technical`, `latest.measures`)을 **미리 만든 gzip 그대로** 전달(`Content-Encoding: gzip`, Worker는 크기·sha256만 확인, 해석 안 함). 최대 1,800,000 B | `views/kis-stock-packs.json`(루트) → 64개 샤드 중 하나 → 자산 API → 묶음 안 구간 Range 1회 = 4회 |
| `GET /kis/stock` | `?part=qgv` 정확히 | 같은 세대의 `kis-qgv/1` 객체(순위 없음, `rank: null`)를 gzip 그대로 전달 | 루트 → 자산 API → 자산 = 3회 |

- 비공개 자료 원천: `kco994553-star/investment-system1-kis-private`의 `data` 브랜치 + 그 저장소의 prerelease 자산(`kis-view-<평가일>-<해시>`). 읽기 토큰 `PRIVATE_REPO_READ_TOKEN`(Worker Secret).
- 실제 크기(문서 `KIS_STOCK_VIEW_RELEASES_20261120.md`): 종목 파일 최대 344 KB, 압축 140 KB. [확인]
- 배포: `.github/workflows/private-history-deploy.yml`(수동, 환경 `private-worker`, 모의 시험 → `deploy_private_history_worker.py deploy` → 익명 거절 확인). [확인]

### 1.2 브라우저 쪽 [확인]

- `web_app/kis-private.js`: Worker 경로 이름을 쓰는 유일한 웹 파일. `ROUTE = {status:'/kis/status', stock:'/kis/stock'}`, `PARTS.stockQgv = ?part=qgv`. 토큰은 메모리에만, 요청은 `credentials:'omit'`, `cache:'no-store'`, `referrerPolicy:'no-referrer'`, `redirect:'error'`. 저장(localStorage·캐시) 없음.
- Worker 주소는 코드에 박혀 있지 않고 `web_assets/app-config.js`의 `privateHistoryWorkerOrigin: 'https://private-investment-history.kco994553.workers.dev'`에서 `prices.js`가 읽어 `createClient`에 넘긴다.
- `private-expand-live.js`: 패널 한 번 누름 = 한 읽기(`technical` → `[['stock',symbol]]`, `qgv` → `[['stockQgv',null]]`). `/kis/status`는 「읽기 토큰 상태 확인」 별도 누름에서만.
- Pages 가드 예외 `PAGES_PRIVATE_EXCEPTIONS['kis-private.js']`: 고정 sha256 `262d3da6…5e75`, 경로 `('/kis/status','/kis/stock')`, 스키마 `('kis-bars/1','kis-bars/1/analysis','kis-technical-measures/1','kis-qgv/1','kis-status/1','kis-stock-view/1')`.

### 1.3 CSP 현재 값 [확인]

`app.html`(= `web_app/index.html` + 배너, `tools/web_app_preview.py`가 CSP를 바꾸지 않음):

```
default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client https://apis.google.com/js/api.js https://apis.google.com/_/scs/; style-src 'self' https://accounts.google.com/gsi/style; worker-src 'self'; manifest-src 'self'; connect-src 'self' https://sheets.googleapis.com https://oauth2.googleapis.com https://private-investment-history.kco994553.workers.dev; img-src 'self' data:; frame-src 'self' https://accounts.google.com https://docs.google.com https://www.tradingview-widget.com; object-src 'none'; base-uri 'none'; form-action 'none'
```

`app-scope.html`(0단계 미리보기, `tools/build_scope_preview.py` `CSP` = 가드 `EXAMPLE_PREVIEW_CSP`):

```
default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'none'; img-src 'self' data:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'
```

`connect-src 'none'`이라 Worker뿐 아니라 **같은 출처의 공개 JSON도 읽을 수 없다.**

### 1.4 Pages 파일 수 [확인]

- `MAX_ENTRIES = 192`(2026-10-20 오너 승인으로 128→192). 디렉터리 검사에서 루트 항목 수로 센다.
- `ALLOWED_NAMES`는 정확히 189개(고정 해시 166개 + 검사기 있는 JSON 이름들 + 미리보기 3개).
- `tests/test_scope_preview.py`: 시험 빌드 182개 + 실배포에만 생기는 JSON 이름 7개(live-only) = **189/192**(PR-C 전 186). 즉 지금 허용된 이름이 모두 배포되고, 새 이름 하나는 곧 파일 하나다.

---

## 2. 1~2단계에 필요한 비공개 읽기 전체 목록

결론: **새 비공개 자산은 「운영 팩」 하나**이고, 새 Worker 경로는 그 팩을 내주는 경로 하나다. 나머지(기업 가격, 기업 단위 기술 지표)는 기존 `/kis/stock?symbol=`를 그대로 쓴다.

| # | 자료(명세 근거) | 단계 | 담는 곳 | 경로 | 새 경로? |
|---|---|---|---|---|---|
| R1 | 운영 팩 — 기업 표: KIS V 기준 종합·Q·G·V, `kis-qgv/2` 비공개 순위(시장·섹터·하위 산업), 6개월 수익률(`momentum_6m`), 당일 등락(`daily_return_pct`), 15개 상세 요인, 분류·나라 칸, 대표 행 키(§2.4, §5.1 순위표, §6, §9.2) | **1** | `screen-population-pack/N` 자산 하나 | 제안 `GET /kis/pack?population=operating` | **예** |
| R2 | 운영 팩 — 그룹 지수 표: `market/sector/industry`별 지수·일별 등락·상승/평가/구성 수·`ma5`·`ma20`(§5.1 큰 카드 1·2) | 2 (시장 지수는 1단계에 가능) | R1과 같은 자산 | R1과 같음 | 아니오(R1에 포함) |
| R3 | 운영 팩 — 기술 필터 값: `momentum_3m/6m/12m`, `volatility_6m`, `dollar_volume_6m`(§5.2, DC-58 고정 설정 판) | 2 | R1과 같은 자산 | R1과 같음 | 아니오 |
| R4 | 운영 팩 — 섹터별 기준 점수(비공개 먼저, §4): `sector-qgv-default/0.1.0` 종합·Q·G·V, 섹터별 기준 순위, 미산출 사유 | 2 | R1과 같은 자산(열 추가, 팩 판 올림) | R1과 같음 | 아니오 |
| R5 | 기업 가격 시계열(§2.4 요약 차트, §9.1 「기업 화면 2회 = 팩 + 그 기업 가격」) | 1 | 기존 `kis-stock-view/1` | **기존** `GET /kis/stock?symbol=<KEY>` | 아니오 |
| R6 | 기업 단위 기술 지표(§5.4 1차, DC-58: SMA 20·60·120, 볼린저 등 17열 + `latest.technical`·`latest.measures`) | 1 | R5와 같은 자산 | **기존** `/kis/stock?symbol=` | 아니오 |
| — | 기존 `?part=qgv`(`kis-qgv/1`) | — | 새 화면은 쓰지 않음(R1이 KIS V와 순위를 함께 줌). 옛 화면 패널용으로 그대로 둠 | 기존 | — |
| — | `/kis/status` | — | 새 화면의 화면 이동 흐름에서는 읽지 않음. 만료 임박은 응답 헤더 `X-Private-Token-Expires-On`(이미 `/kis/stock`이 냄)으로 표시, R1도 같은 헤더 [가정] | 기존 | — |
| — | `/history` | — | 새 화면은 쓰지 않음(요청마다 외부 시세를 가져오는 옛 경로, §9.1-1과 맞지 않음) | 기존 | — |

명세 1~2단계에 있지만 비공개 읽기가 아닌 것: 공식 Q·G·V·순위(`qgv-official.json`), 공개 분류 파일(§2.6), 공시·뉴스, 경고등(공개 부분), 보유 장부·내 설정·내 판단(기기). 가격을 쓰는 경고등(§5.5 「비공개 구역에만」)은 1단계 목록에 명시돼 있지 않아 묶음 A에서 뺐다(필요하면 팩 안의 작은 표로 넣어 경로를 늘리지 않는 쪽을 권함 — 6절 Q9).

### 2.1 R1 운영 팩 상세

- **경로 제안 A(권장)**: `GET /kis/pack?population=operating` — 질의는 정확히 이 문자열 하나. `candidate`는 4단계에 따로 승인(§9.2 「후보 팩은 Worker CPU 측정 뒤」).
  - 처리: `data` 브랜치 `views/screen-packs.json`(새 포인터, `screen-pack-root/1`: 세대 키 + 모집단별 `asset_id, bytes, sha256, json_bytes, json_sha256`) 1회 → 자산 API 1회 → 302 대상 1회 = 상류 3회. 지금 `?part=qgv`와 같은 모양이고 `kisAssetBytes`를 그대로 쓴다. gzip 바이트를 해석하지 않고 그대로 전달(§9.1-1).
  - 포인터를 기존 `kis-stock-pack-root/1`에 넣지 않는 이유: 그 루트는 `exactKeys` 검사라 키를 더하면 `/kis/stock`의 판독기와 게시 워크플로가 함께 바뀐다. 따로 두면 팩을 되돌려도 옛 화면 패널(`/kis/stock`)이 영향받지 않는다.
- **대안 B**: 기존 경로에 고정 질의 하나 추가 `GET /kis/stock?part=operating`(`?part=qgv` 선례). 가드의 경로 목록은 그대로지만 비공개 루트 판(`kis-stock-pack-root/2`)과 `/kis/stock` 판독기가 바뀌고, 「종목 하나의 화면」이라는 경로 의미가 흐려진다. 어느 쪽이든 새 비공개 응답이므로 오너 승인 대상이다.
- **응답 모양**: 미리 만든 파일 하나. `screen-population-pack/1`(Codex #642 초안, `implementation/docs/research/screen_phase0/README.md`)의 열 이름 한 번 + 행 배열 모양. 최상위: `schema, data_kind, generation_id, evaluation_day, score_reference_id, rank_policy('official-ticker-key/1'), rank_source('kis-qgv/2'), rank_label('비공개 · KIS 기준 · 공식 아님'), classification_version, group_index_version('equal-weight/1'), population_id, population_name, sector_dictionary, companies, group_index, rank_aliases`. 2단계 섹터별 기준은 열 추가 → `/2`(Codex 계약 필요, 6절 Q3). [확인: 예시 열 집합] [가정: /2 열]
- **크기 추정** [가정, 합성 값으로 계산]: 기업 505행 × 약 50열 ≈ 0.30 MB JSON; 그룹 지수 36범위(시장 1 + 섹터 10 + 하위 산업 25) × 60거래일 ≈ 0.29 MB → **합계 약 0.6 MB, gzip 약 0.15 MB**(무작위 소수라 실제 압축은 더 잘 될 것). 지수를 252거래일 보관하면 약 1.5 MB로 상한 1,800,000 B에 가깝다 → **팩에는 최근 60거래일(차트 ② 기간)만 싣고 전체 이력은 비공개 쪽에 둘 것**을 권함.
- **만드는 배치** [확인: 워크플로 구조] [가정: 팩 추가]: 비공개 저장소 `.github/workflows/kis-stock-publish.yml`의 단계 「Build and check the view generation (no token, no outbound request)」. 이 단계는 Secret 환경변수가 없고 외부 요청도 없으며, 고정된 공개 커밋의 생산자(`investment_system.research.kis_stock_journal` `restore`)를 `data` 체크아웃에서 돌려 이미 종목 화면 묶음과 `kis-qgv/1` 객체(`official_reference(...)`)를 만든다. KIS 키는 같은 작업의 다른 단계 「KIS daily pages (keys in this step only…)」에만 들어간다. 운영 팩은 같은 `restore`에서 이미 만든 값(종목별 가격 행, `latest.measures`, QGV 객체)과 이미 수집된 비공개 입력(`data/classification/…`, 고정 재무 입력)으로 만들 수 있으므로 **KIS 키 없는 계산 단계에서 생산 가능**하다(오너 규칙: KIS 키는 수집 단계에만). `mode=restore` 실행은 KIS 호출이 없다. 섹터별 기준 엔진은 공개 저장소 `research/sector_qgv_registry.py`(`sector-qgv-default/0.1.0`)에 있다.
  - 게시: 팩 gzip을 같은 prerelease에 자산 하나로 올리고(자산 상한 999, 지금 약 518 + 묶음), 목록 검증 뒤 `views/screen-packs.json`을 묶음 루트와 **같은 커밋**으로 바꾼다.
- **캐시**: Worker는 지금처럼 `private, no-store`(엣지·브라우저 캐시 없음). 브라우저는 받은 팩을 **메모리에만** 두고 같은 로그인 세션 동안 재사용한다(`kis-private.js`의 「저장하지 않음」 원칙 유지). 새로 고침·재로그인 때만 다시 읽는다.
- **읽기 예산**: 범위 화면 = 비공개 구역에 처음 들어갈 때 R1 1회, 이후 범위·탭·필터·정렬 이동은 0회 → §9.1의 「범위 화면 1회」 충족.

### 2.2 R5·R6 기업 가격과 기술 지표

- 기존 `GET /kis/stock?symbol=<KEY>` 그대로. 새 경로·Worker 변경 없음. 응답은 기존 `kis-stock-view/1`(최대 344 KB, 압축 140 KB 실측). 생산: 같은 `restore` 단계(이미 운영 중). [확인]
- 기업 화면 예산: R1(아직 없으면) + R5 = **최대 2회** → §9.1 충족. 팩이 이미 있으면 1회.
- Worker가 5초 간격을 강제하므로 기업 화면에 바로 들어오면 두 번째 읽기(가격)는 약 5초 뒤에 간다. 명세 §7(「받은 값 먼저, 가격 차트 자리에 읽는 중」)과 맞다. 같은 속도 제한기를 옛 화면(`app.html`)과 공유한다. [확인]

### 2.3 예산 요약

| 화면 | 비공개 읽기 | 근거 |
|---|---|---|
| 공개 구역 전체 | 0 | §1, §6 |
| 범위 화면(시장·섹터·하위 산업, 모든 탭) | 1 (R1, 세션당 한 번) | §9.1-2 |
| 기업 화면 | ≤2 (R1 + R5; R1이 있으면 R5만) | §9.1-2 |
| 1분 상한 | 12회, 간격 ≥5 s, 동시에 1건 (Worker 변경 없음) | `wrangler.toml`, `MIN_SPACING_MS` |

---

## 3. `app-scope.html` CSP 변경

- 1단계부터 새 앱은 공개 JSON(`qgv-official.json` 등, 같은 출처)과 Worker를 읽어야 하고, 비공개 구역 로그인에 구글 GIS가 필요하다. `app.html`이 이미 허용한 것 가운데 **필요한 것만** 옮긴다(Sheets, `apis.google.com`, TradingView, `docs.google.com`, `worker-src`, `manifest-src`는 옮기지 않음 — 새 화면은 시트 가격 불러오기를 만들지 않음, DC-54).
- 제안 값:

```
default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; style-src 'self' https://accounts.google.com/gsi/style; connect-src 'self' https://oauth2.googleapis.com https://private-investment-history.kco994553.workers.dev; img-src 'self' data:; frame-src https://accounts.google.com; object-src 'none'; base-uri 'none'; form-action 'none'
```

  - `connect-src`: `'self'`(공개 JSON) + `https://oauth2.googleapis.com` + Worker 주소 하나. 세 값 모두 `app.html`에 이미 있다. `oauth2.googleapis.com`은 GIS 토큰 회수(`revoke`)용으로, 지금 `kis-private.js`의 연결 끊기는 메모리만 지워 쓰지 않을 수도 있다. 그래도 승인 범위를 한 번에 정하기 위해 처음부터 넣는다. 화면 시험에서 쓰지 않는 것이 확인되면 그 값을 **빼는** 것은 좁히는 변경이라 다시 승인받지 않는다(6절 Q7). [확인: app.html 값]
  - 공개 구역만 쓰는 `connect-src 'self'`는 오너 12/4 승인으로 #652에서 먼저 반영했다. 묶음 A 승인은 그 위에 `https://oauth2.googleapis.com`, Worker 주소, GIS 세 곳만 더한다.
  - `frame-src https://accounts.google.com`, `style-src …/gsi/style`, `script-src …/gsi/client`: `app.html`과 같은 GIS 허용. [확인: app.html 값]
  - `robots noindex, nofollow`, 인라인 스크립트 0은 그대로.
- 가드에서 바꿔야 하는 것(지금 `pages_artifact_guard.py` 0단계 경계 `example_preview_boundary`):
  1. `EXAMPLE_PREVIEW_CSP`가 `connect-src 'none'`을 고정 → 위 값으로 새 상수(예: `SCOPE_APP_CSP`)를 고정. `tools/build_scope_preview.py`의 `CSP`와 `tests/test_scope_preview.py`의 `assertIn("connect-src 'none'", …)`도 함께.
  2. `EXAMPLE_PREVIEW_REFUSED`의 `.json` 이름 거절 → 공개 자료 파일 이름을 읽어야 하므로 제거(또는 허용 이름 목록과 같은 이름만 허용).
  3. `workers\.dev` 거절 → `app-scope.js`·`app-scope.css`에는 유지(주소는 `app-config.js`에서 읽음), `app-scope.html`은 CSP 메타 안의 Worker 주소 한 번만 허용.
  4. 비공개 열 이름 거절(`private_rank|momentum_\d|volatility_\d|dollar_volume|daily_return|group_index`) → 팩 판독기를 `kis-private.js`(이미 예외 파일)에 두고 화면은 판독기가 준 객체만 쓰면 `app-scope.js`에 대해 **유지 가능**. 판독기를 `app-scope.js`에 두면 이 거절을 풀어야 한다(6절 Q6).
  5. 「예시 자료」 표시 필수 → 실자료 연결 단계에서 예시 자료를 모두 빼므로(§0-6, DC-51) 표시 필수를 없애고 경계 이름을 바꾼다.
  6. `PAGES_PRIVATE_EXCEPTIONS['kis-private.js']`: 경로에 `'/kis/pack'`(안 A일 때), 스키마에 `'kis-qgv/2'`(판독기가 `rank_source`를 검사할 때) 추가, 새 sha256 고정. `screen-population-pack/N`은 `kis-`/`private-` 접두가 아니라 예외가 필요 없다. `tests/test_private_boundary_static.py`의 경로 고정도 함께. `app-scope.html`은 `kis-private.js`를 이름으로 불러오므로 Worker 경로를 쓰는 파일은 여전히 이 하나다.
- Worker 쪽 변경은 없다: `ORIGIN`이 `https://kco994553-star.github.io` 하나라 같은 출처의 `app-scope.html` 요청도 그대로 통과한다. [확인]

---

## 4. Pages 파일 수

| 단계 | 더해지는 Pages 파일 | 수 | 누계(지금 189) |
|---|---|---|---|
| 1 | 새 화면 코드: 0단계처럼 모듈을 `app-scope.js` 하나로 묶고(`build_scope_preview.SOURCES`), 스타일은 `app-scope.css` 하나 | 0 | 189 |
| 1 | 다시 쓰는 기존 파일(`kis-private.js`, `app-config.js`, `prices.js`, `action.js`, `store.js`, `core.js`, `parts.js`, `qgv-v2.js` 등): 모두 이미 허용·배포된 이름 [확인] | 0 | 189 |
| 1 | 예시 자료 제거: `scope-example-data.js`는 `app-scope.js` 안에 묶여 있어 파일 수 변화 없음 | 0 | 189 |
| 2 | 공개 분류 파일 `screen-public-classification/1`(§2.6). 기존 `company-classification.json`(SIC 그룹 v0, 옛 화면용)과 다른 새 이름 → 실배포에만 생기는 JSON 이름 하나 | +1 | **190** |
| 3 | 포트폴리오(기기 장부) 0, 범위별 뉴스(기존 `news-signals.json`·`sec-disclosures.json`·DART) 0, 매크로 곡선·섹터 사이클·연쇄 효과는 자료 계약이 아직 없음 → 공개 파일이 생기면 하나당 +1 | 0~3 [가정] | 190~193 |

- **1~2단계는 상한 상향이 필요 없다(190/192).** 조건은 「새 화면 코드와 스타일은 `app-scope.js`/`app-scope.css` 두 파일에만 묶는다」 하나다. 파일당 상한 2 MiB도 넉넉하다(지금 묶음 원본 합계 약 100 KB).
- 3단계는 새 공개 자료 파일이 3개면 193으로 상한을 넘는다(최악의 경우). 오너 지시대로 **한도 상향을 묶음 A와 함께 한 번에 요청한다: 192 → 196**. 근거: 3단계 최악 193 + 계약이 확정되며 생길 수 있는 여유 3. 파일당 2 MiB 상한, 이름 허용 목록(`ALLOWED_NAMES`)과 고정 해시 검사는 그대로라, 상한만 올려서는 새 파일이 생기지 않는다(새 이름은 따로 가드 PR과 검토가 필요). 3단계 자료 계약이 확정돼 실제 필요 수가 정해지면 그 수를 이 문서에 적는다.

---

## 5. 승인 요청 (오너용)

**요청하는 것 (4건)**

1. **새 비공개 Worker 경로 1개**: `GET /kis/pack?population=operating`
   - 하는 일: 오너 구글 인증과 기존 속도 제한(1분 12회, 5초 간격)을 그대로 거친 뒤, 비공개 저장소의 미리 만든 「운영 팩」 파일 하나(운영 504의 KIS V 기준 점수·비공개 순위·수익률·기술 필터 값·그룹 지수·섹터별 기준 점수)를 압축 그대로 전달. Worker는 집계하지 않는다.
   - 팩은 KIS 키가 없는 기존 계산 단계(`kis-stock-publish`의 view 생성 단계)가 이미 수집된 자료로 만든다.
   - 되돌리기: 배포 전 Worker 버전 ID를 기록해 Cloudflare에서 이전 버전으로 되돌림. 자료만 멈출 때는 `data` 브랜치의 `views/screen-packs.json` 전환 커밋을 `git revert`(경로는 「자료 없음」 404로 답하고 `/kis/stock`은 영향 없음).
2. **새 화면(`app-scope.html`) CSP 넓힘**: 승인 범위는 3절의 값 하나다. `connect-src 'self'`(#652에서 이미 반영) 위에 `https://oauth2.googleapis.com`과 기존 Worker 주소 `https://private-investment-history.kco994553.workers.dev`를 더하고, 로그인용 구글 GIS 세 곳(`script-src https://accounts.google.com/gsi/client`, `style-src https://accounts.google.com/gsi/style`, `frame-src https://accounts.google.com`)을 더한다. 모두 `app.html`이 이미 허용한 값의 부분집합이며, 이 밖의 호스트·지시어는 더하지 않는다. 시험에서 쓰지 않는 값을 빼는 것만 승인 없이 한다. 가드의 0단계 CSP 고정과 「.json 이름 금지」 「예시 자료 표시 필수」를 새 화면 실자료 단계에 맞게 바꾸고, `workers.dev`·비공개 열 이름 금지는 `app-scope.js`에 유지한다.
   - 되돌리기: 해당 PR revert → 0단계 CSP(`connect-src 'none'`)와 가드 고정으로 복귀, 또는 `SCOPE_PREVIEW_PUBLISH = False`로 새 화면을 게시에서 뺌.
3. **Pages 가드 예외 1건 수정**: `kis-private.js` 예외의 경로 목록에 `/kis/pack`, 스키마 목록에 `kis-qgv/2` 추가(새 해시로 다시 고정). Worker 경로를 쓰는 공개 파일은 여전히 이 하나뿐이다.
   - 되돌리기: 해당 PR revert → 이전 해시와 목록으로 복귀.
4. **Pages 파일 수 상한 192 → 196**(`pages_artifact_guard.py` `MAX_ENTRIES`). 1~2단계는 190/192로 충분하고, 3단계 최악의 경우(193)를 위해 지금 함께 올린다. 허용 이름 목록·고정 해시·파일당 크기 검사는 그대로.
   - 되돌리기: 해당 PR revert(196 → 192). 그때 배포 파일이 192를 넘으면 게시가 멈추므로, 3단계 파일을 뺀 뒤에만 되돌린다.

**함께 알리는 것 (승인 대상인지 오너 판단)**

- 비공개 저장소 `kis-stock-publish.yml`의 키 없는 view 생성 단계에 운영 팩 생산과 포인터 파일 게시를 더함. KIS 호출 수는 변하지 않는다. 되돌리기: 워크플로 PR revert + `data` 전환 커밋 revert(정리 작업이 이전 세대를 항상 남김).

**요청하지 않는 것**

- 기업 가격·기술 지표용 새 경로(기존 `/kis/stock?symbol=` 재사용), 섹터별 기준·기술 필터용 별도 경로(팩에 포함), 전체 시장 후보 팩(`population=candidate`, 4단계에 CPU 측정 뒤 따로), 속도 제한 변경, Worker의 요청별 집계, 공개 구역의 KIS·가격 자료, `app.html`·`index.html` 변경, 옛 경로 삭제, KIS 실행·일정 변경.

---

## 6. 열린 질문과 위험

1. **경로 모양 A/B**: 새 경로 `/kis/pack?population=operating`(권장: 옛 화면과 분리, 되돌리기 독립) 대 기존 `/kis/stock?part=operating`(가드 경로 목록 불변, 그러나 비공개 루트 판과 기존 판독기가 바뀜). 오너가 고르게 할지 Main이 정할지.
2. **팩은 1단계 전제다**: 명세 표는 「운영 팩과 Worker 경로」를 2단계 시작 조건에 두지만, 1단계 비공개 구역의 「KIS V 기준 값과 순위」(`kis-qgv/2`)도 팩에서만 온다. 묶음 A의 경로는 1단계 비공개 부분의 전제다.
3. **팩 계약 판**: `screen-population-pack/1`에는 `sector_model_rank` 한 열뿐이다. 섹터별 기준 종합·Q·G·V, 섹터 안 순위, 전체 시장에서 「자기 섹터 안 상위 몇 %」(§4)를 생산자가 줄지 화면이 정렬로 낼지, 미산출 사유 열 — Codex 계약(`/2`) 필요.
4. **그룹 지수 이력**: 오너 12/4 결정 DC-104로 닫힘. 그룹 지수는 현재 구성으로 과거 구간도 계산하고 「현재 구성 기준 · 과거 구성 변화 미반영」으로 표시한다. 순위·점수·필터는 그 날짜에 유효한 분류만 쓴다(#651). 기준일 규칙과 견적은 Codex가 정한 뒤 명세 v7에 들어간다.
5. **팩 크기**: 60거래일 보관 시 약 0.6 MB(gzip 약 0.15 MB), 252거래일 보관 시 약 1.5 MB로 상한(1,800,000 B)에 가깝다. 팩 보관 기간을 60(또는 80)거래일로 고정할지. 실자료로 측정 필요.
6. **판독기 위치**: 팩 판독기를 `kis-private.js`에 두면 `app-scope.js`의 비공개 열 이름 금지를 유지할 수 있지만, 화면이 필터 지표 ID를 판독기가 내준 상수로만 가리켜야 한다. `app-scope.js`에 두면 그 금지를 풀어야 한다.
7. **GIS와 CSP**: 승인 값(3절)에 `oauth2.googleapis.com`(connect)과 `frame-src https://accounts.google.com`이 들어 있다. 화면 시험(폭 390·1440)에서 실제로 쓰이는지 확인하고, 쓰이지 않으면 뺀다(좁힘). 더하는 일은 없다.
8. **갱신 주기**: `kis-stock-publish`는 워크플로 안의 일정은 주석 상태이고, Main의 예약 작업이 매일 04:05 UTC에 수동 실행으로 한 번 부른다(오너 승인된 매일 수집). 팩은 그 실행의 키 없는 단계에서 같이 만들어지므로 매일 새로워진다. 실행이 실패한 날은 이전 세대 팩이 그대로 남는다.
9. **가격을 쓰는 경고등**(§5.5): 비공개 구역 전용인데 1단계 목록에 경로가 없다. 필요하면 팩 안의 작은 표로 넣어 새 경로 없이 해결할지.
10. **속도 제한 공유**: 옛 화면과 새 화면이 같은 제한기를 쓴다. 기업 화면을 빠르게 넘기면 5초마다 한 기업. 새로 고침마다 팩 1회가 다시 든다(메모리만 쓰기 때문).
11. **Worker CPU(무료 요금제)**: 팩 경로는 작은 포인터 JSON 하나 + 약 0.15 MB sha256이라 `/kis/stock`(루트·샤드 해석 + 구간 sha256)보다 가볍다고 추정. 배포 뒤 실측해 기록.
12. **두 구역 분류 일치**(§2.6): 팩은 비공개 분류(`data/classification/…`)를, 공개 구역은 공개 분류 파일을 쓴다. 같은 판인지 `classification_version`으로 대조하고, 다르면 「분류 버전 불일치」로 보이는 계약 시험 필요.

### 6.1 Main 권장 답 (오너가 다르게 정하지 않으면 이대로 구현)

| 질문 | 권장 | 이유 |
|---|---|---|
| 1 경로 모양 | A `GET /kis/pack?population=operating` | 옛 화면 `/kis/stock`과 판독기·포인터를 나눠 따로 되돌릴 수 있다 |
| 2 팩은 1단계 전제 | 그렇다. 1단계 비공개 부분은 경로 배포와 팩 첫 게시 뒤에 연다 | 공개 부분(공식 값)은 경로 없이 먼저 연다 |
| 3 팩 계약 `/2` | Codex 계약 PR로 정한다. 생산자가 모형 판·모집단·평가일·분류 판, 섹터별 Q/G/V·종합·순위와 그 순위의 분모·미산출 사유, 현재 구성 지수의 기준일·판·표시 문구·실제 이력 공백을 넘기고 화면은 읽기만 한다. 묶음 A 승인은 경로·CSP·예외의 경계만 정하고 열 목록은 정하지 않는다 | 열 추가는 경계 변화가 아니다 |
| 4 그룹 지수 이력 | DC-104: 지수는 현재 구성으로 과거 구간까지 계산하고 「현재 구성 기준 · 과거 구성 변화 미반영」 표시. 팩에는 최근 60거래일 | 오너 12/4 결정 |
| 5 팩 크기 | 지수 이력은 최근 60거래일만 싣는다. 첫 실측을 기록하고 1,800,000 B의 절반을 넘으면 보고 | 상한 여유 |
| 6 판독기 위치 | `kis-private.js`(이미 예외 파일) | `app-scope.js`의 비공개 열 이름 금지를 유지한다 |
| 7 GIS와 CSP | 승인 값은 3절의 CSP 하나다(`'self'`, `https://oauth2.googleapis.com`, Worker 주소, GIS 세 곳). 시험 뒤에는 쓰지 않는 값을 빼는 것만 한다 | 요청 표와 실제 CSP를 한 값으로 맞추고, 넓히는 변경을 따로 만들지 않는다 |
| 9 가격 경고등 | 팩 안의 작은 표로 넣는다(새 경로 없음) | 경로 수를 늘리지 않는다 |
| 10·11 속도 제한·CPU | 바꾸지 않는다. 배포 뒤 CPU 실측을 기록 | 묶음 A는 제한을 넓히지 않는다 |
| 12 분류 판 대조 | 화면이 `classification_version`을 대조하고, 다르면 「분류 버전 불일치」로 표시. 계약 시험 포함 | 두 구역의 숫자 섞임 방지 |

### 6.2 구현 순서 (승인 뒤)

1. Codex: `screen-population-pack/2` 계약과 생산자(공개 저장소 연구 모듈, 합성 자료 시험).
2. Main: 비공개 워크플로의 키 없는 view 생성 단계에 팩 생산·포인터 게시 추가(KIS 호출 수 변화 0, 키 전달 단계 변화 0).
3. Main: Worker `/kis/pack` 경로와 시험 → 배포(되돌리기 버전 기록, 오너 Approve).
4. Main: 가드(CSP 상수, `.json` 거절 해제, 예시 표시 필수 해제, `kis-private.js` 예외 재고정, `MAX_ENTRIES` 196)와 새 화면 1단계 코드.
5. 각 PR은 다른 세션 검토 0건 + 모든 검사 통과 뒤 병합(DC-101).
