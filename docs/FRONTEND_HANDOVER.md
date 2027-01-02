# 프론트엔드 인수인계 — 자문 세션 → Codex Frontend

- 작성 2026-12-23, 자문 세션. 대표 지시(12/23 19:38 KST)에 따른 문서다.
- 기준: 기본 가지 `claude/investment-system-top500-validation-alrugm`의 `403b19b1`. 같은 커밋이 12/23에 Pages에 게시돼 있다.
- 이 문서는 길잡이다. 세부 규칙의 원문은 화면 명세와 계약 문서이고, 어긋나면 원문을 따른다.
- 이 문서에는 투자 자료, 종목별 가격, 보유값, 인증 정보를 적지 않는다.

## 0. 먼저 할 일

1. 아래 순서로 읽는다: `START_HERE.md` → `docs/SPEC/DIRECTION_CHANGES.md` → `WORKING_RULES.md` → 화면 명세 → 이 문서.
2. 3.1의 시험을 기준 커밋에서 돌려 같은 결과가 나오는지 본다.
3. 열린 화면 PR **#812**(`9add70ae`)의 상태를 확인한다. Codex 수정 요청 1건(댓글 7989801041)을 반영했고 **재검토를 기다린다. 아직 병합할 수 있는 상태가 아니다.** 새 작업은 병합된 뒤의 기본 가지에서 시작한다.
4. #437에 인수 확인을 남긴다.

### 역할이 바뀌며 정해야 할 것

| 항목 | 지금까지 | 확인이 필요한 점 |
|---|---|---|
| 화면 담당 | 자문 세션(DC-116, 결정 124) | 이번 지시로 Codex Frontend. DC-116과 START_HERE 4.1·4.2를 Main이 고쳐야 한다 |
| 독립 검토 | Codex가 자문 세션의 화면 PR을 검토 | 만든 쪽이 스스로 검토하게 된다. 다른 세션이 검토하는 것을 권한다(5.6의 1번) |
| 병합·게시 | Main | 화면 담당은 PR만 올린다. Main 역할도 12/23에 Codex Main으로 인계됐다(#437의 7991638057, 문서 #814·#815) |

## 1. 공식 시안

### 1.1 원본

| 항목 | 값 |
|---|---|
| 파일 | `implementation/docs/frontend_v2/SCREEN_SIYAN_20261210_V47.html` |
| SHA-256 | `3a41c518fdeb498ad10cfc4cdc3452a6b2009f53fb97a373a7bc1003caa04bdf` |
| 크기 | 391,959바이트 |
| 들어온 커밋 | `4bfac803`(#774, 2026-12-10) |
| 지위 | 대표 12/10 「이게 기준이 될 시안」. 모양과 배치의 기준. Pages에는 게시하지 않는다 |
| 명세 | `implementation/docs/frontend_v2/SCREEN_SPEC_20261129.md`(v8). 동작과 숫자는 명세가 우선한다 |

파일 하나로 열리고 서버가 필요 없다. 숫자와 기업 이름은 모두 예시다. 위쪽 「시안 설정」 띠에서 PC 배치를 켤 수 있다. 「시안 설정」 띠, 예시 숫자, 어두운 색은 실제 화면으로 옮기지 않는다. 대표 계정에 게시된 시안 아티팩트의 내용도 해시가 같다(12/23 확인).

### 1.2 변경 이력

| 판 | 날짜 | 어디에 있나 |
|---|---|---|
| 첫 시안 | 11/27~11/29 | `SCREEN_SIYAN_20261129.html`. 지금 가지에는 없고 커밋 `bb4c634e`에 있다 |
| 12/5판 | 12/5 | `SCREEN_SIYAN_20261205.html`, 커밋 `5a6bd7a8`(DC-110) |
| v12~v46 | 12/6~12/7 | `SCREEN_SIYAN_20261206.html`의 커밋 이력. v17 `68f8248f`, v21 `84547926`, v25 `163bf839`, v30 `c521bddd`, v34 `5b22ed14`, v38 `339555c0`, v41 `0f49314c`, v42 `6267fe6d`, v46 `b8acbd59` |
| **v47** | 12/10 | 기준. 결정 109~115, 119, 120 반영 |

번호마다 파일이 따로 있지는 않다. 옛 판은 `git show <커밋>:<경로>`로 꺼낸다. v11 이전과 v33처럼 커밋이 없는 번호도 있다.

### 1.3 확정된 화면 구조

- 세 선택이 따로 움직인다: 구역 × 탭 × 범위. 지금은 비공개 전용이라 구역 단추가 없다.
- 탭 7개, 순서 고정: 리더보드 · QGV 설정 · 기술적 분석 · 매크로 · 뉴스·공시·관계망 · 포트폴리오 · 프롬프트.
- 범위: 전체 시장 → 섹터 → 하위 산업 → 기업. 하위 산업이 하나뿐인 섹터는 그 단계를 건너뛴다.
- 한 화면 = 지금 범위의 큰 카드 + 바로 아래 범위의 작은 카드 + 기업 순위표.
- 휴대폰: 위쪽 탭 띠, 작은 카드 두 줄, 아래에서 올라오는 필터 창. PC(1024px 이상): 왼쪽 카드, 가운데 큰 카드와 표, 오른쪽 필터와 미리보기.
- 기업 홈 순서: 요약 → 핵심 차트 4장 → 다섯 가지 분석 → 기업 더 알기 → 같은 산업 순위표 → 질문 만들기.
- 노란색은 지금 탭에만 쓴다. 값이 없으면 회색 「NA」이고 0으로 쓰지 않는다.

결정 1~106의 원문은 명세 13절에 있다. 107번부터는 #437 댓글에 있고, 화면에 닿는 것은 아래와 같다.

| 결정 | 내용 | 근거(#437 댓글) |
|---|---|---|
| 107 | 유형별 「먼저 확인할 것」 문구 승인 | 7476678472 |
| 109·110 | 다이버전스 한도 63·21거래일, 패턴 2종 채택, 10일 효율비는 숫자로, 종가 위치 제외. 「연구 기본값 · 검증 전」 표시 | 7478024176 |
| 111~115 | 기업 성격은 두 축 + 꼬리표, 늦은 자료는 표시하고 분류, 「자산 비중 큼」은 뺌, 「최근 적자」는 자료 보강 뒤 | 7478024176, 7479230843 |
| 119 | 「이익 감소」 꼬리표를 따로 둔다. 「회생 검토 후보」는 아직 붙이지 않음 | 7512871791 |
| 120 | 기술 탭 패턴은 객체마다 한 줄 | 7513052271 |
| 124 | 화면에 보이는 것은 시안 기준 | 7569751061 |
| 126 | 「내 판단」 카드, 기기에만 저장 | 7641788525 |
| 127 | 공개 분류를 기다리는 화면을 대역 자료로 먼저 만듦 | 7668660246 |

### 1.4 시안 이후 바뀐 대표 결정

| 결정 | 화면에 미치는 것 |
|---|---|
| D-1216-6 (12/16) | 비공개 전용. 로그인 관문이 첫 화면이고 구역 단추가 없다. 시안의 공개·비공개 단추는 더 이상 기준이 아니다 |
| D-1216-6-5 | 비공개 공식 V의 가격은 검증된 KIS 정규장 종가. 첫 KIS 판 전까지는 11/11 기준본 |
| D-1220-1·2 (12/21) | P2 병합·게시, 비공개 경로 6개와 형식 6개 허용 |
| D-1220-4 | 화면에 세 가지를 반드시 표시: 「2026-11-11 기준본」, 「KIS 공식 판 준비 중」, 공식 평가 가격 기준일과 최신 가격 기준일의 차이 |
| D-1216-5 | 계정 저장소 Worker 배포 보류. 개인 포트폴리오 저장과 수익률 추적도 보류 |
| 12/23 지시 | 휴대폰 위쪽 간소화, 메뉴, 기업 화면 순서, 차트 밀도 등은 대표가 고르기 전에 바꾸지 않는다 |

### 1.5 구현 상태

「됨」은 코드가 게시됐고 합성 자료로 시험했다는 뜻이다. **실제 운영 로그인으로 확인한 항목은 없다.**

| 화면 | 구현 | 기다리는 자료 | 시안에는 있고 아직 없는 것 |
|---|---|---|---|
| 로그인·로그아웃·만료 | 됨 | | |
| 전체 시장·순위표·필터 | 됨 | 운영 팩(지수, 등락), 섹터별 기준 | 6개월·등락 열 |
| 섹터·하위 산업 | 됨 | 공개·비공개 분류 | |
| 기업 홈 | 됨 | 재무 차트, 레이더, 관계 | AI 정리 자리(예약 작업 전) |
| QGV 설정·상세 | 됨 | 원지표 파일, 개인 V | |
| 기술적 분석 | 일부 | 일봉의 실제 연결 확인, 일일 지표, 패턴 표 | 가격 눈금, 날짜, 거래량, 짚으면 나오는 값, 주봉, 확대, 시나리오, 내 노트 |
| 매크로 | 일부 | 시장 위치, 월별 경고등, 경기 국면, 섹터 사이클 | 과거 빈도 |
| 뉴스·공시 | 됨 | 뉴스는 19개 기업만 | 섹터별 소식 요약 |
| 관계망 | 됨 | 관계 자료 | |
| 포트폴리오 | 「연결 전」 안내만 | 보유 연결 | 탭 전체. 저장과 수익률 추적은 보류 |
| 프롬프트 | 됨 | | 추가분 v1.1 |

월별 경고등, 경기 국면, 섹터 사이클, 연쇄 효과, 관계 요약은 화면이 먼저 만들어져 있고 자료가 없으면 카드가 나오지 않거나 「준비 중」이다.

## 2. 구조

### 2.1 파일

경로는 모두 `implementation/` 아래다.

| 파일 | 하는 일 |
|---|---|
| `src/investment_system/product/web_app_scope/index.html` | 껍데기. CSP와 스크립트 순서. `app-scope.html`로 게시 |
| `…/web_app_scope/scope-screens.js` | 화면 전부, 이동, 상태, 로그인 관문(약 3,100줄) |
| `…/web_app_scope/scope-state.js` | 탭·범위·주소 규칙. 순수 함수 |
| `…/web_app_scope/scope-aggregate.js` | 중앙값, 분위, 필터 판정, 내 설정 미리보기. 순수 함수 |
| `…/web_app_scope/scope-public-live.js` | 공개 파일 판독기. 게시본을 화면 모형으로 바꾼다 |
| `…/web_app_scope/scope-example-data.js` | 예시 자료. 만들어지는 파일이라 손으로 고치지 않는다 |
| `…/web_app_scope/scope.css` | 양식 전부 |
| `…/web_app_scope_parts/` | 부품과 부품 시험. 계산과 자료 검사는 여기서 한다 |
| `tools/build_scope_preview.py` | 묶음 순서, 게시 부품 목록, CSP |
| `tools/pages_artifact_guard.py` | 게시 가드와 해시 고정 |
| `src/investment_system/product/web_app/` | 옛 화면. 고치지 않는다. `kis-private.js`(비공개 경로 이름이 있는 파일)도 Main 소관이다 |

`app-scope.js`는 예시 자료 → 분류 이름 사전(생성) → aggregate → state → public-live → screens 순서로 이어 붙인 것이다. 빌드 도구나 프레임워크는 없다.

### 2.2 화면별 담당 함수 (`scope-screens.js`)

| 화면 | 함수 | 읽는 부품 |
|---|---|---|
| 전체 틀 | `screen` `layout` `render` `top` `crumbs` `band` | |
| 전체 시장·범위 카드 | `bigCard` `smallCards` `opIndexBlock` `drawGroupIndex` | operating-view |
| 순위표 | `rankTable` `sortRows` `fitPager`, 비공개는 `privRankTable` | operating-view |
| 필터 | `filterPanel` `qgvBuilder` `classGroup` `sheet` `fab` `patFilterCard` | pattern-filter |
| 검색 | `search` `searchHits` `searchList` | |
| 기업 홈 | `companyCard` `summary` `coreCharts` `analysisCards` `moreCard` `askCard` | company-financial-charts, display-axes |
| 주가·사건 | `eventsBlock` `priceBlock` | operating-disclosures, event-price-response |
| 스탯 레이더 | `radarCard` `drawRadar` | stat-radar-values |
| QGV | `qgvCard` `cmpCard` `decompCard` `personalCard` `qgvDetailCard` | qgv-detail |
| 기술적 분석 | `techCard` `techModel` `drawTechChart` `techIndText` `techPatText` `techDailyText` | chart-sensitivity, pattern-* |
| 매크로 | `phaseCard` `judgeCard` `lightsCard` `monthlyCard` `cycleCard` `economyCard` `chainCard` `macroCard` | private-market-phase, monthly-warning-card, quarterly-cycle, economy-history-card |
| 뉴스·공시 | `newsCard` `newsBrief` `operatingCard` | operating-disclosures |
| 관계망 | `relCard` `relMini` `relSvg` `relDrag` `relSummaryCard` | relationship-view |
| 프롬프트 | `promptCard` `promptDetail` `promptGuard` | `web_app/screen-prompts-live.js` |
| 로그인 | `gateScreen` `askLoad` `start` `endLive` `authWatch` `privateStrip` | private-live, private-hookup |

공통 부품은 파일 앞쪽에 있다: `card` `head` `privHead` `btn` `chip` `off` `seg` `segBtn` `na` `ex` `ram`. 새로 만들기 전에 이것을 쓴다.

### 2.3 판독기

화면은 `IS2Scope.live` 하나만 본다. 경로 이름은 화면에 쓰지 않는다.

| 함수 | 공개 판독기 | 비공개 판독기(`private-live.js`)가 바꾸는 것 |
|---|---|---|
| `load` | 중앙 게시본 | 비공개 공식 판 + 분류. 로그인 전에는 요청 없이 `AUTH_REQUIRED` |
| `signal` | 없음 | 세션 번호. 로그아웃이면 `null` |
| `loadCompany(kind,key)` | 없음 | `charts`, `relations`, `disclosures`. 기업별, 세션에 한 번 |
| `loadMacro`, `loadDetail` | 공개 파일 | 세션의 비공개 자료 |
| `loadNews`, `loadLights`, `loadOperating` | 공개 파일 | 그대로. 로그인 뒤에도 공개 파일을 읽는다 |

- 비공개 전용인지는 `privOnly()`가 정한다: `signal`과 `loadCompany`가 있으면 참. 두 상태의 문구가 다르면 `pz(두 구역 문구, 비공개 전용 문구)`를 쓴다.
- 판독기는 예외를 던지지 않고 `{ok:false, reason}`을 준다. 사유를 화면 말로 바꾸는 표는 `privWhy`, `gateFail`, `detailWhy`에 있다.
- 한 세션의 문서는 모두 같은 판이어야 한다. 다르면 `PRIVATE_EDITION_CHANGED`다.
- 가격 팩, 일봉, 보유는 `private-hookup.js`의 `peek`·`read` 계열로 읽는다. 구역 이름은 `PRIV_SECTIONS`에 있다.

계약 문서: `docs/PRIVATE_ROUTES_CONTRACT_P1.md`(비공개 6경로), `docs/scope/PRIVATE_HOOKUP_CONTRACT_20261206.md`(팩과 일봉), `web_app_scope_parts/*.md`(부품마다). 두 가지를 섞지 않는다: 일봉은 `kis-stock-view/1`, 재무 차트 ①②④는 `private-charts/1` 안의 schema 2다.

### 2.4 로그인과 세션

1. 첫 화면은 로그인 관문이다. 그 전에는 비공개 요청이 0건이다.
2. `connect()`는 구글 파일이 없으면 받기만 하고 `{prepared:true}`를 준다. 구글 창은 다음 호출에서 열린다.
3. #812부터는 브라우저가 같은 누름으로 인정하면(`navigator.userActivation.isActive`) 화면이 곧바로 한 번 더 부른다. 아니거나 창이 막히면 단추가 「구글 로그인 창 열기」로 바뀌고 두 번째 누름을 기다린다.
4. 토큰은 메모리에만 있다. 길어도 1시간이고 30초 먼저 끝난 것으로 본다.
5. 세션 번호가 바뀌면 `endLive`가 읽은 것을 모두 버리고 관문으로 돌아간다. 늦게 온 답은 `CANCELED`로 버린다.

### 2.5 상태와 캐시

| 무엇 | 어디 | 언제 지워지나 |
|---|---|---|
| 화면 선택(탭, 정렬, 필터, 내 설정) | `V` | 새로 고침 |
| 탭과 범위 | 주소 `#/<탭>/s/<섹터>/i/<하위 산업>/o/c/<기업>` | 뒤로 가기가 동작한다. 구역은 주소에 넣지 않는다 |
| 읽은 자료 | `NEWS` `OP` `AX` `FIN` `MACRO` `LIGHTS` `DETAIL` `CO` `PRICES` `RADAR` `PV` | 비공개 자료는 세션이 바뀔 때 |
| 최근 검색, 즐겨찾기, 내 판단 | `IS2.store`의 기기 저장 키 3개 | 사용자가 지울 때 |

기기 저장은 이 세 키만 허용된다: `investment.web.v1.recent-search`, `…company-favorites`, `…macro-cycle-user-estimate`. 다른 저장은 시험이 실패한다. 실패한 읽기는 보관하지 않으므로 「다시 읽기」가 다시 요청한다.

그리기는 상태를 바꾼 뒤 `render()`로 전체를 다시 그리는 방식이다. 초점은 `focusKey`, 고른 탭의 가로 위치는 `keepTabInView`가 되살린다. 클릭 뒤에 잡아 둔 DOM 요소는 이미 떨어져 있을 수 있다.

### 2.6 CSS와 반응형

- 휴대폰 우선이고 갈림은 1024px 하나다(`PC` 매체 질의).
- 색과 크기는 `:root` 변수로 쓴다. 누르는 곳은 `--tap` 44px이고, 마우스가 있는 넓은 화면에서만 작아진다.
- 위쪽 띠 높이는 `fitTop`이 `--sc-top-h`로 넣고, 기술 차트가 그 아래에 고정된다.
- `style` 속성은 쓰지 않는다. CSP가 막는다.
- 제목 글꼴은 저장소에 둔 Jua 부분 집합이다. 외부 글꼴을 부르지 않는다.

### 2.7 차트

- 공개 자료 차트는 SVG(`finChart`, `ecChart`, `relSvg`), 가격에서 나온 차트는 canvas다(`drawTechChart`, `drawPrivateCharts`, `drawRadar`, `drawGroupIndex`).
- **가격과 거기서 나온 판단은 `[data-ram-price]` 요소의 글자와 canvas에만 나타난다.** 값에 따라 요소 수, class, 속성, 링크가 달라지면 안 된다. 순위표의 별표도 같은 규칙이다.
- 값이 없으면 `canvasNote`로 「차트 없음 · 아래 문장 참고」를 그리고 이유는 문장으로 적는다.
- 재무 차트의 빈 해는 0이 아니라 빈칸이고, 정정된 해에는 표시를 붙인다.

### 2.8 게시 한도와 가드

| 한도 | 값 | 지금(`403b19b1`에 #812를 얹은 빌드) |
|---|---|---|
| 파일 수 | 200 | 191 |
| 파일 하나 | 2 MiB | `app-scope.js` 약 412,000바이트 |
| 전체 | 8 MiB, 6 MiB부터 경고 | 약 5.85MB. 날마다 바뀌는 자료 파일은 빠져 있다 |

- 묶음에 넣으면 안 되는 것: `.json` 이름, `거래소:코드` 꼴의 문자열, `workers.dev`, 비공개 경로와 형식 이름, `private_rank`, `momentum_숫자`, `volatility_숫자`, `dollar_volume`, `daily_return`, `group_index`.
- 비공개 경로 이름은 `kis-private.js`와 Main의 판독 파일에만 둔다.
- 화면을 고치면 `APPROVED_SHA256`의 해시를 갱신한다(3.2). 그 밖의 가드 규칙과 CSP는 Main 소관이고, 넓히려면 대표 승인이 필요하다.
- 새 파일을 게시하려면 가드 목록에 올려야 한다. 그래서 차트 계열 부품은 `scope-part-technical.js` 하나로 묶여 있다.

## 3. 검증

### 3.1 시험

`implementation/`에서 실행한다. 확인한 환경은 Node 22.24, Python 3.13, Playwright 1.63이다. CI는 Playwright 1.58.2를 쓴다.

```bash
node tools/web_app_scope_aggregate_node_test.js
node --test src/investment_system/product/web_app_scope_parts/private-live.test.js
node tools/scope_private_reader_browser_test.js
node tools/web_app_scope_browser_test.js          # 약 5분
python3 -m pytest -q tests/test_scope_preview.py tests/test_pages_artifact_guard.py \
  tests/test_scope_private_hookup.py tests/test_web_app_preview.py tests/test_pages_cockpit_build.py \
  tests/test_scope_classification_names.py tests/test_company_financial_charts_reader_v2.py \
  tests/test_private_boundary_static.py
```

| 시험 | `403b19b1` | #812 `9add70ae` |
|---|---|---|
| 화면 브라우저 | 2,877 | 2,937 |
| 집계 규칙 | 1,068 | 1,068 |
| 비공개 판독기 단위 | 24 | 24 |
| pytest | 174 | 174 |

두 열 모두 12/23에 새로 받은 저장소에서 돌린 결과다. 실패는 0이고 비공개 판독기 브라우저 시험도 #812에서 통과했다. 화면 시험의 구역: `privOnlyWalk`(비공개 전용), `e2eWalk`(실제 판독기, 다섯 폭), `stateWalk`(실패 상태), `flowWalk`(이용 흐름), `pressWalk`(로그인 누름), `newsLineWalk`(소식 줄의 공시 상태), `privateDetail`(가격 값의 흔적 검사), `relWalk` `mwWalk` `qcWalk` `ecWalk` `chWalk` `finWalk`(카드별).

### 3.2 해시 다시 고정하기

묶음에 들어가는 파일을 고칠 때마다 실행한다. 저장소에 없는 도구라 여기에 적는다.

```python
# implementation/ 에서: python3 repin.py
import hashlib, pathlib, re, sys
sys.path[:0] = ['tools', 'src']
import build_scope_preview as b
p = pathlib.Path('tools/pages_artifact_guard.py'); s = p.read_text(encoding='utf-8'); changed = []
for name, data in {**b.outputs(), **b.part_outputs()}.items():
    h = hashlib.sha256(data).hexdigest(); m = re.search(r'"%s": "([0-9a-f]{64})"' % re.escape(name), s)
    if m and m.group(1) != h: s = s.replace(m.group(1), h); changed.append(name)
p.write_text(s, encoding='utf-8'); print('repinned', changed)
```

게시 묶음 전체 확인:

```bash
python3 tools/build_pages_cockpit.py --out /tmp/pages-check   # 없는 폴더여야 한다
python3 tools/pages_artifact_guard.py --artifact-dir /tmp/pages-check
```

### 3.3 합성 자료와 로그인

- 공식 게시본 대역: `tools/qgv_official_fixture.js`. KIS 판은 `kisVariant`.
- 비공개 팩 대역: `web_app_scope_parts/private-pack-synthetic.js`. 게시하지 않는다.
- 공시 목록: `tools/operating_disclosures_fixture.js`. 재무 차트는 화면 시험의 `FIN_FIX`가 가리키는 파일을 쓴다.
- 구글과 Worker는 Playwright가 응답을 대신한다. `e2eWalk`가 본보기다.
- 새 검사는 고치기 전 코드에서 실패하는 것을 먼저 확인한다.

한 구역만 돌리려면 시험 파일을 `tools/_rk.js`로 복사해 `for (const [w, h] of [[390, 844], [1440, 1000]]) await walk(` 줄 앞에 원하는 함수 호출과 `return;`을 넣는다. 올리기 전에 지운다.

### 3.4 휴대폰 화면과 게시본 점검

폭은 360, 390, 412, 768, 1440이다. 아래 스크립트는 **게시된 화면**에 공개 게시본과 합성 로그인을 넣고 화면별 그림을 남긴다. 실제 Worker에는 요청이 가지 않는다. 네 번째 값으로 로컬 빌드 폴더를 주면 고친 화면을 게시 전에 볼 수 있다. `EXPIRES=36`이면 약 6초 뒤 만료를 볼 수 있다.

```js
// node replay_live.js <출력 폴더> [폭,폭] [검색어] [로컬 빌드 폴더]
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const [OUT, W = '360,390,412,768,1440', Q = 'AAPL', LOCAL] = process.argv.slice(2);
const B = 'https://kco994553-star.github.io/Investment-System1/', HOST = /private-investment-history\./;
const GIS = `window.google={accounts:{oauth2:{initTokenClient(o){return{requestAccessToken(){setTimeout(()=>o.callback({access_token:['stub','sign','in'].join('-'),expires_in:${process.env.EXPIRES || 3600},scope:'openid email'}),0);}};}}}};`;
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch(), g = await b.newContext(), get = async (f) => (await g.request.get(B + f)).json();
  const PUB = await get('qgv-official.json'), MAC = await get('macro-evidence.json'), DAY = process.env.DAY || new Date().toISOString().slice(0, 10);
  for (const w of W.split(',').map(Number)) {
    const c = await b.newContext({ viewport: { width: w, height: w < 1024 ? 844 : 1000 }, hasTouch: w < 1024, isMobile: w < 768 }), p = await c.newPage(), errs = [], asked = [];
    p.on('pageerror', (e) => errs.push(String(e)));
    await c.route('https://accounts.google.com/**', (r) => r.fulfill(r.request().url().endsWith('client') ? { contentType: 'text/javascript', body: GIS } : { contentType: 'text/css', body: '' }));
    const h = { 'access-control-allow-origin': new URL(B).origin, 'access-control-allow-headers': 'authorization', 'access-control-allow-methods': 'GET', 'cache-control': 'no-store' };
    const send = (r, status, x) => r.fulfill({ status, headers: h, contentType: 'application/json', body: JSON.stringify(x) });
    await c.route(HOST, (r) => {
      const u = new URL(r.request().url()), kind = u.pathname.split('/').pop(), v = 'private-' + kind + '/1';
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: h, body: '' });
      asked.push(u.pathname);
      if (kind === 'qgv') return send(r, 200, { schema: v, edition_day: DAY, price_source: 'BASELINE_20261111', price_source_since: null, publication: PUB });
      if (kind === 'macro') return send(r, 200, { schema: v, edition_day: DAY, evidence: MAC });
      return send(r, 404, { error: { code: u.pathname.startsWith('/private/') ? 'PRIVATE_NOT_READY' : 'ROUTE_NOT_FOUND' } });
    });
    if (LOCAL) await c.route(/\/(app-scope|scope-part)[^/]*$/, (r) => { const f = path.join(path.resolve(LOCAL), new URL(r.request().url()).pathname.split('/').pop()); return fs.existsSync(f) ? r.fulfill({ path: f }) : r.continue(); });
    await p.goto(B + 'app-scope.html', { waitUntil: 'networkidle' });
    for (let i = 0; i < 2 && await p.$('[data-k=gate-login]'); i++) { await p.click('[data-k=gate-login]'); await p.waitForTimeout(1200); }
    await p.locator('[data-band=private]').waitFor();
    const shot = async (n) => {
      await p.waitForTimeout(900); await p.screenshot({ path: `${OUT}/${n}-${w}.png`, fullPage: true });
      console.log(w, n, await p.evaluate(() => 'over ' + (document.documentElement.scrollWidth - innerWidth) + ' height ' + document.documentElement.scrollHeight));
    };
    await shot('board'); await p.fill('[data-k=search]', Q); await p.click('[data-hit]'); await shot('company');
    for (const t of ['qgv', 'technical', 'macro', 'news', 'portfolio', 'prompts']) { await p.click(`[data-k=tab-${t}]`); await shot(t); }
    await p.click('[data-k=priv-logout]'); await p.locator('[data-gate]').waitFor(); await shot('logout');
    console.log(w, 'page errors', errs.length, 'stub worker requests', asked.length); await c.close();
  }
  await b.close();
})();
```

이 스크립트의 결과는 실행한 날의 게시본에 달려 있다. 다시 비교할 수 있게 하려면 다음을 함께 적는다.

- 화면: 로컬 빌드 폴더를 주어도 `app-scope.*`와 `scope-part*`만 바뀐다. 나머지 스크립트와 공개 JSON은 Pages에서 받는다. 게시 커밋 SHA와 `app-scope.js`의 SHA-256을 적는다.
- 자료: 받은 `qgv-official.json`의 SHA-256과 평가 기준일을 적는다.
- 날짜: `DAY`를 주지 않으면 오늘 날짜(UTC)가 판 날짜로 들어간다. 비교할 때는 `DAY=2026-12-23`처럼 고정한다.
- 12/23 점검은 `403b19b1` 게시본, 11/11 평가 게시본으로 했다.

게시본에 기대지 않는 재현은 `e2eWalk`로 한다.

그림에는 공개 게시본의 기업별 점수가 들어간다. 저장소, PR, 댓글에 올리지 않는다.

### 3.5 실제 운영 확인

실제 로그인은 대표만 할 수 있다. 세션은 비밀번호를 받거나 입력하지 않는다. 점검표 11항목은 #437의 7988651510에 있고, 대표는 이상한 번호만 알려 준다. #812가 게시되면 1번의 「두 번 누름」은 「창이 안 열리면 한 번 더」로 바뀐다.

세 가지를 섞어 보고하지 않는다: 합성 시험, 게시본 + 합성 로그인, 실제 로그인. 마지막을 하기 전에는 LIVE_VERIFIED로 적지 않는다.

### 3.6 아직 확인하지 못한 것

- 실제 운영 로그인 뒤의 모든 화면
- 실제 휴대폰에서 로그인 창이 한 번에 열리는지
- 실제 일봉으로 그린 기술 차트
- 섹터·하위 산업 화면의 실자료 상태
- 세션 만료는 390 폭의 합성 로그인으로만 확인
- 화면 읽기 프로그램으로 들어 보는 점검

## 4. 잔여 과제

### 4.1 자료를 기다리는 것 (Main 소관)

| 자료 | 화면에 나올 것 |
|---|---|
| `sec-qgv2-official.json` (지금 404) | QGV 상세의 재무 원지표 |
| `/private/charts` | 핵심 차트 ①②④ |
| `/private/classification` | 섹터·하위 산업 카드, 섹터 안 순위, 같은 산업 순위표 |
| `/private/relations` | 관계망 |
| 운영 팩 | 그룹 지수, 시장 위치, 레이더, 개인 V, 일일 지표, 패턴 표 |
| 보유 연결 | 포트폴리오 |

답을 기다리는 계약 질문: 로그인 뒤에도 공개 파일 7종을 읽는데, 그대로 둘지 비공개 경로로 옮길지. 그리고 비공개 `disclosures`·`relations` 문서는 지금 읽음 상태만 표시한다.

### 4.2 결함 (#812에서 고침, 재검토 대기)

포트폴리오의 「예시 자료」 문구, 기업 홈 소식 줄, 숨은 NA 이유, 반복된 실패 문장, 로그아웃 단추 이름, 로그인 두 번 누름, 필터의 보유 문구, 휴대폰 검색칸 위치. 모두 회귀 검사가 있다. 소식 줄은 공시 목록을 읽지 못했거나 발행사가 연결되지 않은 기업을 「확인 불가」와 이유로 말하고, 목록을 읽었는데 그 기업이 없을 때만 「범위 밖」이라고 한다(`newsLineWalk`가 여덟 가지 상태를 검사).

### 4.3 개선 후보

1. 기술 차트에 가격 눈금과 날짜, 그다음 거래량과 짚기(시안에 있음, 우선순위 높음).
2. 휴대폰에서 본문이 372~394px에서 시작한다(360·390 폭). 기술 탭은 고정된 차트까지 합쳐 844px 가운데 369px을 쓴다.
3. 자료가 없을 때 「—」만 있는 섹터 카드 10개와 레이더 칸 6개.
4. 영어 법인명만 있는 기업 이름.
5. `scope-screens.js`가 크다. 나눌 때는 묶음 순서와 가드 해시만 바뀌게 하고, 기능 수정과 섞지 않는다.

### 4.4 대표가 골라야 하는 것

그림은 대표에게 비공개로 전달했다(`P2_화면점검_20261223.pdf`). **아직 답이 없다. 답이 오기 전에 만들지 않는다.**

| | 선택지 | 추천 |
|---|---|---|
| ① 휴대폰 위쪽 | A 그대로 / B 안내를 한 줄로 / C 안내와 상태 상자를 한 줄로 | C. 줄인 문구는 「자세히」에서 모두 보인다. 다만 D-1220-4의 표시 의무를 줄이는 일이라 승인이 필요하다 |
| ② 자료 없는 카드 | A 그대로 / B 한 문장으로 접기 | B |
| ③ 기술 차트 | 눈금·날짜 먼저 / 거래량·짚기까지 한 번에 | 눈금·날짜 먼저 |

메뉴 구조, 기업 화면 순서, 순위 변화 표시, 새 포트폴리오 화면은 아직 안을 만들지 않았다.

### 4.5 옛 PR

- #766(핵심 차트 첫 안)은 #805로 대체됐고 충돌 상태다. 닫을지는 Main이 정한다.
- #536, #538 묶음의 화면은 병합하지 않기로 했다(DC-56).

## 5. 지켜야 하는 것

1. 비밀값, 토큰, 키는 채팅, 저장소, Pages, 로그, 문서 어디에도 쓰지 않는다.
2. 원시 가격, 보유, KIS 자료와 거기서 나온 값은 공개 저장소, Pages, 공개 로그에 두지 않는다. 채팅에는 개수만 적는다.
3. KIS 주문·계좌·잔고 경로는 부르지 않는다. 가드와 CSP를 약하게 하지 않는다.
4. 공식 QGV 점수, 순위, 관문과 계산 23.1은 화면에서 바꾸지 않는다. 운영 자료와 판독기 계약을 화면 쪽에서 혼자 바꾸지 않는다.
5. 공개 화면에는 관계 사실만 두고, 추론·미확인 관계의 개수를 드러내지 않는다. GICS/MSCI 코드와 지수·ETF 구성 목록은 쓰지 않는다.
6. 일하는 방법:
   1. 역할을 나눈다. 만드는 쪽은 Codex Frontend, 독립 검토는 만들지 않은 세션, 병합·게시와 가드·계약은 Main이다. 독립 검토의 0건은 병합 조건이지 병합 권한이 아니다. 검토를 맡을 세션은 대표가 정한다.
   2. 검토한 SHA 그대로 병합한다. 검토 뒤 커밋이 바뀌면 다시 검토한다.
   3. 결제가 아닌 화면 판단은 대표가 자문 세션에 위임했고(결정 122) #437에 「위임 판단 n」으로 적어 왔다(16번까지). 이 위임은 자문 세션에 준 것이라 자동으로 넘어가지 않는다. 대표가 확인하기 전에는 Codex Frontend가 위임 판단을 새로 만들지 않고 대표에게 묻는다. 보안 경계, 결제, 시안 구조 변경은 처음부터 위임에 들어 있지 않다.
   4. 병합 중에 기본 가지를 확인하는 명령이 실패하면 커밋이 조용히 빠질 수 있다. 푸시 뒤 `git log`로 SHA를 확인하고 댓글에 쓴다.

## 6. 저장소에 없는 자료

| 자료 | 내용 | 공개 여부 | 넘기는 방법 |
|---|---|---|---|
| 대표 지시문과 세션 보고 | 텍스트 111개 | 비공개 | 비공개 묶음 |
| 대표 휴대폰 화면 | 그림 50개 | 비공개. 개인 정보가 있을 수 있음 | 비공개 묶음 |
| 앞선 비교 그림 | 그림 16개 | 비공개로 취급 | 비공개 묶음 |
| 초기 안내 문서 | 2개. 저장소의 `START_HERE.md`가 최신본이다 | 비공개로 취급 | 비공개 묶음 |
| 12/23 점검 그림과 보고서 | 다섯 폭, 시안 나란히, 결정안 | 비공개 | 비공개 묶음 |
| 점검 스크립트 | 해시 고정, 구역 실행, 게시본 재현, 시안 촬영, 나란히 붙이기 | 공개 가능 | 핵심 둘은 3.2와 3.4에 실음. 나머지는 비공개 묶음 |
| 옛 작업 폴더의 기술 메모 | `tech_notes.md`, 이전 촬영 스크립트 | — | **없어졌다.** 12/23 실행 환경이 바뀌며 사라졌고, 남은 내용은 이 문서에 다시 적었다 |
| 관련 시안 아티팩트 | 관계망, 필터, 기술적 분석 초기안 등 | 대표 계정 | v47에 합쳐졌다. 주소는 비공개 묶음의 목록에 있다 |

로컬에만 있던 스크립트 6개: `repin.py`(3.2와 같음), `replay_live.js`(3.4와 같음), `focus.sh`(한 구역만 실행), `v47.js`(시안 탭 촬영), `fixed.js`(고친 빌드로 다섯 폭 촬영), `pair.py`(나란히 붙이기). `v47.js`, `fixed.js`, `pair.py`에는 옛 작업 폴더의 절대 경로가 들어 있어 고쳐 써야 한다. 파일마다 크기와 해시는 묶음의 `MANIFEST.md`에 있다.

비공개 묶음은 대표에게 직접 전달했다. 대표가 Codex Frontend에 전달하거나 비공개 저장소에 올린다. 공개 저장소에 올리지 않는다. 작업 중이던 미커밋 코드는 없다.

## 7. 화면 PR 이력

| 묶음 | PR |
|---|---|
| 비공개 구역과 기술 탭 | #734 #739 #746 #747 #748 #750 #752 #756 |
| 로그인 | #761 #762 |
| 시안 맞추기 ①~⑬ | #765 #770 #772 #777 #779 #781 #784 #785 #787 #790 #791 #792 (②는 #766 → #805) |
| 재무 차트 | #802 #805 |
| 비공개 전용(P2) | #799 #806 #807 #810 |
| 결함 수정 | #804 #812(열림) |

각 PR 본문에 이유와 시험이 있다. 검토에서 나온 반례도 그 PR 댓글에 있으니 같은 곳을 고칠 때 먼저 읽는다.
