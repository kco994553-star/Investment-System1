# 새 화면 비공개 연결점 계약 (2026-12-06)

- 작성: Main, 2026-12-06. 근거: 오너 12/6 16:57 결정 「비공개 영역에서는 다 구현을 진행할 수 있다. 공개 구역은 비공개 구역으로 기반을 다 만들고 거기에 정보 공급처만 넣으면 된다.」 자문 세션 요청 「판독 함수 이름과 합성 팩 형식을 먼저 정해 알려 주세요」에 대한 답.
- 코드: `implementation/src/investment_system/product/web_app_scope_parts/private-hookup.js`(어댑터), `private-pack-synthetic.js`(합성 팩을 실행 중에 만드는 모듈), `private-hookup.test.js`(node 시험), `implementation/tests/test_scope_private_hookup.py`(게시되지 않음·가드 거절 확인).
- 이 문서와 코드는 가드 규칙·CSP·Worker 경로를 바꾸지 않는다. 필요한 변경은 8절 후속 작업에 적었다.
- 갱신(2026-12-06, Main, DC-109 P1·P2): 어댑터를 `scope-part-private-hookup.js`로 게시·고정(페이지는 아직 불러오지 않음), `kis-private.js`에 팩 판독 키 `pack`과 `validatePack` 추가·재고정, 새 화면이 `kis-private.js`를 불러옴, `app-scope.html` CSP `connect-src`에 Worker 주소 추가(가드 최소 예외). 8절 P1·P2, 공급처 고르기와 시험용 합성 주입은 9절.
- 갱신(2026-12-09, Main): 5.9 `technical_indicators`·5.10 `pattern_rows` 두 구역 추가(자문 세션 #437 7547504789 「D4를 기다리지 말고 계약 PR을 먼저」, Main 7503015699 결정). 어댑터 모양 검사·합성 팩·node 시험을 넣고 `scope-part-private-hookup.js` 고정 해시만 다시 맞췄다. 가드 규칙·CSP·Worker·`kis-private.js`·워크플로는 바꾸지 않았다. 실제 값의 생산은 8절 P3·P6·P7.
- 갱신(2026-12-09, Main, 로그인 ①): 새 화면이 `app-config.js`(공개 로그인 클라이언트 ID·Worker 주소, 기존 게시 파일)를 이름으로 불러오고, 설정이 있으면 `kisSupplier`에 실제 `kis-private.js` 클라이언트(`createClient`, 옛 화면 `prices.js`와 같은 인자)를 넘긴다. 설정이 없으면 그대로 `LOCKED SUPPLIER_NOT_CONFIGURED`. `view.private.connect()`는 클릭 안에서만(브라우저가 알 수 있으면 `navigator.userActivation`로 확인) 동작하고, 첫 클릭은 구글 로그인(GIS) 스타일·스크립트만 불러와 `{prepared:true}`로 답하며(옛 화면 「구글 로그인 준비」와 같음), 다음 클릭에서 클라이언트의 로그인을 연다. 자동 로그인 없음. CSP는 묶음 A 3절 승인 범위 안에서 GIS 세 곳만 다시 넣었다(8절 L1). `kis-private.js`·Worker·워크플로·가드 규칙은 바꾸지 않았다.
- 표시: **[확인]** 코드에서 직접 확인, **[가정]** 제안·추정.

---

## 1. 연결점 하나: `view.private`

화면은 부품에 `view.private` 하나를 넘긴다. 이것은 `IS2ScopeParts.privateHookup.createHookup({supplier, now, staleAfterDays})`가 만든 객체다.

| 이름 | 형태 | 뜻 |
|---|---|---|
| `view.private.read(section, params?, {signal}?)` | `Promise<Result>` | **유일한 판독 함수.** 구역 이름 하나와(가격 시계열만) `{symbol}`을 받아 결과 하나를 돌려준다. 같은 로그인 세션 안에서 같은 구역은 한 번만 읽고 RAM 사본을 다시 준다. 절대 거부(reject)하지 않는다. |
| `view.private.peek(section, params?)` | `Result \| null` | 읽지 않고 마지막 결과(읽는 중이면 LOADING). 이번 세션에 읽은 적이 없으면 null. |
| `view.private.readRadar(companyId)` | `Promise<record>` | 스탯창 레이더 부품(`stat-radar-values.js`)의 `view.readRadar`에 그대로 넘기는 함수. `stat_radar` 구역에서 한 회사 기록을 꺼내 그 부품의 상태(`LIVE/STALE/NOT_COLLECTED/OUT_OF_SCOPE/UNAVAILABLE`)로 바꾼다. |
| `view.private.audience` | `'PRIVATE' \| 'PUBLIC'` | 부품에 넘기는 청중 표지(3절). |
| `view.private.boundary`, `.priceSource` | 문자열 \| null | 공급처의 경계(`OWNER_PRIVATE`/`SYNTHETIC`)와 가격 출처(`KIS`/`SYNTHETIC`). |
| `view.private.SECTIONS` | 배열 | 아래 10개 구역 이름(5절 표). |
| `view.private.connect()` | `Promise` | 로그인(반드시 클릭 안에서 부른다. 기존 `kis-private.js` 클라이언트의 `connect`와 같음). 공개 화면에서는 `LOGIN_UNAVAILABLE`로 거부. |
| `view.private.disconnect()` | — | 연결 끊기. RAM 사본을 모두 지운다. |
| `view.private.subscribe(fn)` | 해제 함수 | 결과가 바뀔 때(LOADING 포함) `fn(Result)`. |

이름을 `read`로 정한 이유: 기존 `kis-private.js`의 클라이언트는 낮은 층 `get(route, symbol, signal, opts)`(Worker 경로 키)와 `accountRead(kind)`를 이미 쓴다. 화면은 경로가 아니라 **구역**을 고르므로 한 층 위의 `read(section)`로 둔다. Worker 경로 이름은 여전히 `kis-private.js` 한 파일만 쓴다(어댑터는 경로를 적지 않는다) [확인].

### 1.1 결과 `Result` (얼린 객체)

```
{ section, state, reason, asOf, boundary, priceSource, audience, value }
```

| 필드 | 형태 | 규칙 |
|---|---|---|
| `state` | 아래 6개 중 하나 | |
| `reason` | `^[A-Z][A-Z0-9_]{1,63}$` 또는 null | AVAILABLE·STALE·LOADING이면 null |
| `asOf` | `YYYY-MM-DD` 또는 null | 구역의 평가일(구역마다 2절에 적은 필드). 보유 장부는 null |
| `value` | 구역 값 또는 null | **AVAILABLE·STALE일 때만** 값, 그 밖은 늘 null. 깊게 얼린 사본 |

## 2. 상태와 사유

| 상태 | 언제 | 사유 코드 |
|---|---|---|
| `LOCKED` | 읽을 수 없게 잠김(로그인으로 풀리지 않음) | `PUBLIC_AUDIENCE`(공급처 없음 = 공개 화면) · `SUPPLIER_NOT_CONFIGURED`(Worker 주소·클라이언트·팩이 없음) · `READER_PENDING`(Worker 경로는 있으나 `kis-private.js`에 판독 키가 아직 없음) · `PUBLIC_SUPPLIER_NOT_APPROVED`(공개 가격 공급처, 오너 승인 전) |
| `NOT_SIGNED_IN` | 로그인 안 됨·만료·서버가 오너 확인 거부 | `AUTH_REQUIRED` · `AUTH_FORBIDDEN` · `LOGIN_CANCELED` · `LOGIN_REFUSED` · `LOGIN_UNAVAILABLE` |
| `LOADING` | 읽는 중(`peek`·`subscribe`에서만 보임) | null |
| `AVAILABLE` | 모양 검사 통과, 평가일이 신선 | null |
| `STALE` | 모양 검사 통과, 평가일이 오늘(UTC)보다 `staleAfterDays`(기본 4) 달력일 넘게 지남. 값은 그대로 주되 화면은 「갱신 지연」을 표시 | null |
| `FAILED` | 그 밖 | `NOT_PUBLISHED`(팩·Worker에 이 구역이나 종목이 없음; Worker의 `KIS_SERIES_NOT_FOUND`도 이것) · `SECTION_INVALID`(모양 검사 실패, 미래 평가일) · `SECTION_UNKNOWN` · `REQUEST_INVALID`(params 오류) · `SYMBOL_MISMATCH`(가격 답의 종목이 요청과 다름) · `CANCELED`(읽는 중 로그아웃·재로그인·signal 중단) · `RATE_LIMITED` · `UPSTREAM_UNAVAILABLE` · `ROUTE_NOT_FOUND` · `NETWORK_UNAVAILABLE` · `ACCOUNT_*`(계정 저장소 코드 그대로) · `PRIVATE_READ_FAILED`(코드가 아닌 오류) |

- 실패는 RAM에 남지 않는다(다음 `read`가 다시 읽는다). 검사를 통과한 값만 그 세션 동안 남는다.
- AVAILABLE·STALE은 **전달할 때마다**(`read`·`peek`·`subscribe`, RAM 사본 포함) 그 값의 평가일과 현재 시계로 다시 정한다. 처음에 AVAILABLE로 읽은 값도 4일이 지나면 다시 읽지 않아도 STALE이 된다(#721 검토).
- 중단은 **호출자별**이다. 각 호출의 `signal`이 그 호출의 결과만 정한다: 이미 중단된 `signal`이면 RAM 사본이 있어도 공급처·사본을 쓰지 않고 `FAILED CANCELED`, 읽는 중 중단되면 그 호출은 곧바로 `CANCELED`. 같은 구역을 함께 기다리는 다른 호출은 그대로 값을 받는다. 공급처 요청은 구역당 하나를 함께 쓰고, 기다리는 호출이 **모두** 중단했을 때만 그 요청을 중단하며 그때는 그 요청을 **곧바로 RAM에서 내려** 다음 읽기가 새 요청을 시작한다(늦게 끝난 취소 요청은 아무것도 다시 쓰지 않고 구독자에게도 알리지 않음)(#721 재검토).
- 오너 비공개 공급처의 팩 읽기는 세션당 하나를 **모든 팩 구역이 함께** 쓴다. 이 요청은 자체 `signal`을 가지며, 모든 구역에 걸쳐 그 팩을 기다리는 읽기가 **모두** 중단했고 아직 끝나지 않았을 때만 중단·폐기된다. 한 구역(예: `stat_radar`)의 읽기가 모두 중단돼도 다른 구역(예: `market_snapshot`)이 기다리면 팩 요청은 그대로 가고 그 구역은 AVAILABLE이다(#722 검토).
- `company_prices`는 답의 종목이 요청한 종목과 다르면(`requestSymbol` 기준, `private-expand-live.js`와 같음) `FAILED SYMBOL_MISMATCH`이고 남기지 않는다.
- 세션 번호는 공급처가 매 로그인마다 **새로** 낸다(연결 끊기 뒤 다시 로그인해도 이전 번호를 다시 쓰지 않음). 세션 번호가 바뀌면(로그인·로그아웃·만료·403) RAM 사본을 모두 버린다. 이전 세션에서 시작한 읽기의 답은 `CANCELED`이고 남지 않는다.
- 오류 원문·응답 본문은 결과에 싣지 않는다. 사유 코드만.

## 3. 청중 표지 `audience`

- `view.private.audience`가 `'PRIVATE'`인 것은 공급처 경계가 `OWNER_PRIVATE`(오너 비공개) 또는 `SYNTHETIC`(합성 시험)일 때뿐이다. 공급처가 없으면(공개 화면) `'PUBLIC'`.
- 부품은 이 값을 그대로 첫 인자로 받는다. 예: `privateMarketPhase.calculate(view.private.audience, snapshot, history)` — `'PUBLIC'`이면 입력에 손대지 않고 `PRIVATE_ONLY` [확인: `private-market-phase.js`].
- 이 표지는 **표시 분기**일 뿐 접근 권한이 아니다. 접근은 Worker의 서버 쪽 오너 확인(구글 토큰 `tokeninfo`, `ALLOWED_EMAIL`)이 통제한다. 공개 화면에는 공급처가 없으므로 비공개 값이 처음부터 없다.
- 결과의 `boundary`는 `qgv-detail.js` `privateDetail(snapshot, expected, …)`의 `expected.boundary`로 그대로 쓴다(`OWNER_PRIVATE`이면 `priceSource` `KIS`, `SYNTHETIC`이면 `SYNTHETIC`) [확인].

## 4. RAM 전용 규칙

- 값은 이 모듈과 화면의 메모리에만 있다. **DOM 데이터 속성(`data-*`), `localStorage`·`sessionStorage`·IndexedDB·Cache API·쿠키, `console`·오류 보고·분석 도구, URL·해시·제목**에 넣지 않는다. 화면이 값을 그릴 때는 기존 규칙처럼 `[data-ram-price]` 요소의 **텍스트**로만(속성 값 금지) [확인: `private-expand-live.js`].
- 어댑터는 스스로 요청하지 않는다. 비공개 요청은 기존 `kis-private.js` 클라이언트(`credentials:'omit'`, `cache:'no-store'`, `referrerPolicy:'no-referrer'`, `redirect:'error'`)만 보낸다 [확인].
- 새로 고침·연결 끊기·로그아웃이면 사라진다. 다시 들어오면 팩 1회를 다시 읽는다(묶음 A 2.1의 예산 그대로).
- node 시험 「RAM only」가 저장소·`document`·`console`을 함정 객체로 바꾸고 모든 구역을 읽어 손대지 않음을 확인한다.

## 5. 구역과 정확한 JSON 모양

공통 규칙
- **NA는 0이 아니다.** 값이 없으면 `value: null`과 `reason` 코드. 숫자 0은 유효한 값(예: 배당수익률 0).
- 값 칸 `{value, reason}`: `value`가 유한 숫자이면 `reason: null`, `value: null`이면 `reason`은 코드. 둘 다 있거나 둘 다 없으면 `SECTION_INVALID`.
- 날짜 `YYYY-MM-DD`, 시각 `YYYY-MM-DDTHH:MM:SSZ`(UTC). 가격·수량 원문은 십진수 문자열(`^-?\d{1,24}(\.\d{1,18})?$`)이고, 계산 입력(시장 위치)과 점수는 JSON 숫자다(각 부품 계약이 그렇다).
- 어댑터 검사는 「화면이 기대도 되는 뼈대」만 본다. 각 부품은 자기 검증을 그대로 한다(같은 값을 다시 계산하지 않는다).

| 구역 | params | `asOf` 근거 | 소비자 | 출처(오너 비공개) |
|---|---|---|---|---|
| `operating_pack` | 없음 | `evaluation_day` | 범위 화면, 포트폴리오(`pack`) | 운영 팩 `screen-population-pack/2`(`/kis/pack?population=operating`) |
| `market_snapshot` | 없음 | `snapshot.session_day` | `private-market-phase.js` | 운영 팩의 `hookup_sections.market_snapshot` [가정, 후속] |
| `valuation_rows` | 없음 | `priceDay` | `qgv-detail.js` `privateDetail`, 개인 V·손실 표시(#702·#708) | 운영 팩의 `hookup_sections.valuation_rows` [가정, 후속] |
| `stat_radar` | 없음 | 회사 기록 `asOf`의 최댓값 | `stat-radar-values.js`(부품 D) | 운영 팩의 `hookup_sections.stat_radar` [가정, 후속] |
| `peer_comparisons` | 없음 | `evaluation_day` | `portfolio.js` `comparisons` | 운영 팩의 `hookup_sections.peer_comparisons` [가정, 후속] |
| `quotes` | 없음 | `price_day` | 포트폴리오 평가액(`DeviceMarket.withRamQuotes`) | 운영 팩의 `hookup_sections.quotes` [가정, 후속] |
| `technical_indicators` | 없음 | `evaluation_day` | 범위 화면 기술 지표 필터·분포, 기업 화면 새 지표 15종 | 운영 팩의 `hookup_sections.technical_indicators` [가정, 후속 P3·P6] |
| `pattern_rows` | 없음 | `asOf`(= 평가일) | `pattern-filter.js`(패턴 필터·분포) | 운영 팩의 `hookup_sections.pattern_rows` [가정, 후속 P3·P7] |
| `company_prices` | `{symbol}` | `price_day` | 기술 분석, 사건 전후 가격 변화, 안전마진 | 기존 `/kis/stock?symbol=`(`kis-stock-view/1`) [확인] |
| `holdings` | 없음 | 없음(null) | `portfolio.js` `account` | 계정 저장소 `holdings` 종류(`/private/data/holdings`) [확인] |

### 5.1 `operating_pack`

생산자 계약 `implementation/docs/research/screen_phase0/OPERATING_PACK_V2.md` 그대로(`schema: 'screen-population-pack/2'`). 어댑터 검사: `schema`, `data_kind`(오너 비공개 `OWNER_PRIVATE`, 합성 `SYNTHETIC`, 공급처와 일치), `evaluation_day`, `companies.columns`·`companies.rows` 배열. 오너 비공개 팩에 붙은 `hookup_sections`는 이 구역 값에서 떼어 낸다(각 구역으로 따로 읽음). 합성 팩의 것은 열 10개만 있는 축소판이다(전체 /2 열은 `tests/research/test_operating_population_pack.py`의 합성 입력으로 만든다).

### 5.2 `market_snapshot` — 주식시장 위치·순환매

`privateMarketPhase.calculate(audience, snapshot, history)`의 두 인자 그대로:

```
{ snapshot: {
    as_of: 시각, session_day: 날짜(= sessions 마지막), previous_as_of: 시각 | null,
    sessions: [날짜, …]   // 오름차순, 봉이 없는 날도 자리 유지, 마지막이 session_day
    market:  { 날짜: Bar }   // 시장 지수
    sectors: { SECTOR_ID: { 날짜: Bar } }   // 10개 프로젝트 섹터(GROUPS)
    members: [ { issuer_id: 문자열, prices: { 날짜: Bar } } ] },
  history: { observations: { 날짜: 이전 calculate().market }, monthEnds: [날짜] } }
Bar = { close: 양수 숫자, complete: 불리언, available_at: 시각 }
```

- 계열은 **희소해도 된다**: 계산이 쓰는 날짜만 있으면 된다(시장 최근 200일, 섹터 t·t−21·t−42·t−63·t−84, 발행사 t·t−21·t−42). 없는 날짜는 결측(사유는 부품이 낸다).
- **기준값 100으로 바꾼 지수여도 된다**: 계산은 계열마다 비율·크기 비교만 하므로 계열별 배율에 영향받지 않는다. 그래서 생산자는 운영 팩 규칙(「종가 원문은 팩에 넣지 않는다」)을 지키면서 이 구역을 실을 수 있다 [확인: 계산식] [가정: 생산자 채택].

### 5.3 `valuation_rows` — 개인 V·배수·손실 표시

`qgv-detail.js` `privateDetail`의 `snapshot` 그대로 + 개인 선택별 결과:

```
{ boundary: 'OWNER_PRIVATE'|'SYNTHETIC', publicationId: 문자열, priceDay: 날짜, priceSource: 'KIS'|'SYNTHETIC', cutoff: 시각,
  rows: [ { companyId, priceDay(= 위), publicationId(= 위),
            sector: {id, name} | null, industry: {id, name} | null,
            metrics: { per|ev_ebitda|peg|p_fcf|pbr|psr|dividend_yield: {value: 숫자|null, reason} },
            multipleView: valuation-multiple-view/1 display_row 결과 | null } ],
  personal: { '<slot>:<metric>': { slot, metric, label: '내 설정 · 공식 아님', official: false,
              rows: { companyId: { cohort, valid_issuers, signal: 십진수 문자열|null, percentile: 숫자|null, reason,
                                   personal_v: 숫자|null, personal_total: 숫자|null, loss_years_5fy: 정수|null, gate: 불리언 } } } } }
```

- `multipleView`는 `research/valuation_multiple_view.py` `display_row`의 출력(`audience 'PRIVATE'`, `price_source 'KIS'`, `cutoff`, `metrics.<id>.{value 문자열|null, reason, personal_signal, unit}`)이다. 지금 `privateDetail`은 이 칸에 `price_source 'KIS'`만 받으므로 합성 팩에는 `null`로 두고 값은 `metrics`에 둔다(8절 C3).
- `personal`은 오너가 고를 수 있는 7개 조합(`earnings:per|ev_ebitda|peg`, `cash_flow:p_fcf`, `industry_value:pbr|psr`, `shareholder_return:dividend_yield`)을 생산자가 미리 계산해 싣는다. `score_personal_multiples` 행에서 `personal_v`는 `v.score`를 펼친 값이다. 화면은 오너 설정에 맞는 키 하나를 고른다. 순위·공식 값은 바뀌지 않는다.

### 5.4 `stat_radar` — 부품 D

```
{ companies: { companyId: 기록 } }
```

기록은 `stat-radar-values.md`의 입력 `{companyId, companyName, state 'LIVE'|'STALE', asOf, axes, comparisons}` 그대로(축 6개, `market/sector/subindustry/same_type`, `median` 선 포함). 어댑터 검사: 키와 `companyId` 일치. 구역이 STALE이면 `readRadar`가 `LIVE`를 `STALE`로 낮춘다. 명부 밖 회사는 `{state:'OUT_OF_SCOPE', reason:'NOT_IN_PACK'}`, 구역 미게시는 `NOT_COLLECTED`, 그 밖은 `UNAVAILABLE`(사유 = 연결점 사유).

### 5.5 `peer_comparisons` — 포트폴리오 비교

`portfolio.js`의 `view.comparisons` 그대로: `{evaluation_day, generation_id, type_version, companies: {companyId: {confirmed_type, axes, market:{population_id:'operating', axes}, sector:{sector_id, axes}, industry:{industry_id, axes}}}}`, `axes`는 `total|q|g|v` → `{value: 숫자|null, n: 정수, reason}`.

### 5.6 `quotes` — 보유 평가용 종가

```
{ price_day: 날짜, price_source: 'KIS'|'SYNTHETIC',
  quotes: [ { security_reference: {scheme, value}, price: 십진수 문자열, currency, as_of: '<price_day>T00:00:00Z',
              available_at: 시각, source: 'WORKER_CLOSE', time_status: 'SESSION_CLOSE' } ] }
```

`DeviceMarket.withRamQuotes(market, catalog, quotes, now)`에 그대로 넣는 RAM 덧씌우기 형식이다(`WORKER_CLOSE`는 저장 기록에서 거절되고 RAM에서만 허용) [확인]. 환율은 기기 기록을 그대로 쓴다(이 구역에 없음).

### 5.7 `company_prices` — 한 종목 가격 시계열

```
{ symbol, price_day: 날짜(= 마지막 봉), basis: 'RAW'|'SPLIT_ADJUSTED', currency, price_source,
  bars: [ { day: 날짜, open, high, low, close, volume } ] }   // 값은 십진수 문자열 또는 null, day 오름차순
```

오너 비공개 공급처는 기존 `/kis/stock?symbol=` 응답을 `kisPrivate.stockParts` → `validateBars`로 검사한 뒤 이 중립 모양으로 옮긴다(지표 열·분석 객체는 기존 기술 패널 판독기를 계속 쓴다). 기술 분석·사건 전후 가격 변화·안전마진 계산은 이 모양만 받는다.

### 5.8 `holdings` — 계정 장부

계정 저장소 `holdings` 종류의 본문: `account-actual-holdings/1`(`ownership 'USER_ACCOUNT_PRIVATE'`) 또는 한 번도 쓰지 않았으면 `null`. `portfolio.js` `view.account`로 그대로. 어댑터 검사: `schema`, `ownership`. 해시·계보 검사는 `portfolio.js`가 한다.

### 5.9 `technical_indicators` — 운영 504곳 기술 지표 표

운영 모집단(504곳) 전체를 **한 표**로 싣는다. 일봉에서 생산자가 계산한 값만 담고(원시 봉·종가 원문은 싣지 않음), 화면은 지표를 다시 계산하지 않는다. 회사당 한 행이고 지표 성분 하나는 값 칸 하나다.

```
{ version: 'technical-indicators/1', evaluation_day: 날짜, edition: 문자열,
  columns: [ { key, indicator_id, component_id, comparison_basis: null|'market'|'sector'|'industry',
               unit: 코드, label: 문자열|null, settings_label: 문자열|null } ],
  rows: [ { company_id, reason: 코드|null,
            cells: { <key>: { value: 숫자|null, reason: 코드|null,
                              filter_state?: 'ABOVE'|'BELOW'|'AT'|null,
                              first_pivot_day?: 날짜|null, last_pivot_day?: 날짜|null, confirmed_day?: 날짜|null,
                              comparisons?: { market|sector|industry: Comparison } } } } ],
  distributions: { <distribution_id>: { edges: [숫자], bins: [정수], median: 숫자|null, valid_n: 정수 } } }
Comparison = { rank: 정수|null, valid_n: 정수|null, top_pct_numerator: 정수|null, top_pct_denominator: 정수|null,
               reason: 코드|null, distribution_id: 문자열|null }
```

- **열** `columns`: 순서가 있는 열 정의. `key`는 표 안에서 유일하다. DC-58 다섯 열은 지표 ID 그대로(`momentum_3m`·`momentum_6m`·`momentum_12m` 단위 `PERCENT`, `volatility_6m` 비연율화 `PERCENT_PER_DAY`, `dollar_volume_6m` `USD_PER_TRADING_DAY`, `component_id: 'value'`). 결정 109·110의 일일 연구 지표 15종(`research/technical_daily_trial.py`)은 `indicator_id.component_id`, 비교 기준이 있는 성분(베타·상대강도)은 `indicator_id.component_id.basis`(예: `beta.beta.market`)다. `label`은 투자 유용성 검증 상태(예: 효율비 「투자 유용성 미검증」), `settings_label`은 설정의 검증 상태(다이버전스 63·21거래일 「연구 기본값 · 검증 전」). 이번 판의 설정은 `standard` 하나다(다른 설정은 생산하지 않음).
- **행** `rows`: 운영 명부 순서대로 회사당 한 행, `company_id` 유일. 모든 행은 모든 열의 칸을 빠짐없이 가진다(빠진 키 = `SECTION_INVALID`).
- **값 칸**: 5절 공통 규칙 그대로. `value`가 유한 숫자이면 `reason: null`, `value: null`이면 `reason` 코드. **NA는 0이 아니다**(0은 값; 예: 다이버전스 부호 0, 3개월 수익률 0). 칸 사유 예: `HISTORY_SHORT`·`SESSION_GAP`·`SOURCE_MISSING`·`BASIS_UNCONFIRMED`·`INVALID_VALUE`·`INVALID_BAR`·`ZERO_DENOMINATOR`·`BENCHMARK_MISSING`·`CONFIRMED_PIVOT_PAIR_MISSING`·`PIVOT_PAIR_TOO_FAR`·`PIVOT_CONFIRMATION_STALE`·`TRADE_SCOPE_UNCONFIRMED`·`TRADE_SCOPE_OR_CURRENCY_UNCONFIRMED`(생산자 계산 사유 그대로; 목록은 닫혀 있지 않고 어댑터는 코드 형식만 본다). DC-58 생산자(#655 `operating_technical_values.fixed_technical_values`)는 값을 십진수 문자열, 사유를 목록으로 내므로 이 구역에 실을 때 값은 JSON 숫자로, 사유는 목록의 첫 코드로 옮긴다(반올림은 화면 표시 때만). 진단값·참고값은 결측을 채우지 않는다.
- **행 사유** `reason`(자문 세션 요청): 회사 전체를 평가할 수 없을 때(예: `SERIES_UNBOUND` 시계열 연결 없음, `MEASURES_UNAVAILABLE` 지표 문서 없음, 평가 가능한 이력 없음) 코드, 아니면 null. 행 사유가 있으면 그 행의 **모든 칸이 `{value: null, reason: <같은 코드>}`**다(어댑터 검사). 행 사유가 null이어도 일부 칸은 각자 사유로 비어 있을 수 있다.
- **선택 칸 필드**: `filter_state`는 기존 계산의 중심선 대비 위치(값이 null이면 null; 필터 문턱은 사용자가 고른다). 다이버전스 성분은 `first_pivot_day`·`last_pivot_day`·`confirmed_day`를 함께 싣는다.
- **비교** `comparisons`(선택, 생산자가 계산): 같은 평가일·모집단에서 유효한 고유 발행사 기준. 값 내림차순 1위부터, 동점은 ID 오름차순. 상위 % = `top_pct_numerator / top_pct_denominator` = 순위 × 100 / `valid_n`(반올림은 표시할 때만). 유효 5곳 미만이거나 비교 불가이면 `rank`·두 상위 % 칸·`distribution_id`가 null이고 `reason` 코드(예: `FEWER_THAN_5_VALID`, `CLASSIFICATION_MISSING`). 가격 단위 ATR은 비교하지 않는다. 범위가 빠진 비교는 생산하지 않은 것이다(화면은 「비교 불가」).
- **분포** `distributions`: 같은 판·평가일·성분·설정·기준·집단에서만 ID를 재사용한다. `edges`는 `bins`보다 하나 많고 오름차순이며 마지막 구간은 상단을 포함한다. `bins` 합 = `valid_n`. 없으면 `{}`.
- `Result.asOf = evaluation_day`. STALE 규칙은 다른 구역과 같다(2절).
- 어댑터 검사: `version`, `evaluation_day`, `edition`, 열(키 형식·유일, `unit` 코드, `comparison_basis` 목록), 행(`company_id` 유일, 모든 열의 칸, 값 칸 규칙, 행 사유와 칸의 일치, `filter_state`·피벗 날짜 형식), 비교(순위 1..`valid_n`, `valid_n` ≥ 5, 상위 % 분자 = 순위 × 100·분모 = `valid_n`, 비교 불가이면 null + 코드, 값이 null인 칸에는 순위 없음, 분포 ID 존재·분포 `valid_n`과 같음), 분포(경계·구간 수·합).
- 결정 문서 `docs/technical/DAILY_INDICATOR_DECISIONS_20261207.md` 초안(`records`: 증권 ID → 성분 배열)과의 차이: 이 구역은 화면이 쓰는 회사 키(`company_id`)로 행을 두고 성분을 열(`columns`)로 펼쳤다(504곳 필터·분포를 한 표에서 읽기 위해). 성분 필드(`indicator_id`·`component_id`·`comparison_basis`·`unit`·`value`·`reason`·`filter_state`·`label`·`settings_label`·피벗 날짜·`comparisons`·`distributions`)와 순위·상위 % 규칙은 초안 그대로다. 행 사유는 새로 더했다.

### 5.10 `pattern_rows` — 패턴 필터용 기업별 행

생산자 `web_app_scope_parts/pattern-rows-producer.js`의 `patternRows('PRIVATE', evaluation_day, roster, inputs)` **출력 그대로**다(`PATTERN_ROWS_PRODUCER.md`). 원시 봉은 없다.

```
{ asOf: 날짜(= evaluation_day, technical_indicators와 같은 날),
  pattern_rows: [ { company_id,
                    evaluated_kinds: [kind, …] | null,     // 오름차순·중복 없음
                    live_objects: [ { kind, direction: 'UP'|'DOWN'|'NEUTRAL', state: 'FORMED'|'CONFIRMED_OBSERVING' } ] | null,
                    reason: 코드 | null,
                    support:    { bp: 숫자 ≥ 0 | null, reason: 코드 | null },
                    resistance: { bp: 숫자 ≥ 0 | null, reason: 코드 | null },
                    inside_zone: 불리언 | null, has_upper_resistance: 불리언 | null } ] }
```

- 명부 순서대로 발행사당 한 행, `company_id` 유일. `patternFilter`(`pattern-filter.js`)가 행을 그대로 읽는다(`matchPattern`·`current`·`stateBucket`·`counts`).
- **패턴 증거**: 판정 가능하지만 살아 있는 객체가 없으면 `live_objects: []`. 판정 불가이면 `evaluated_kinds`·`live_objects`가 **둘 다 null**이고 행 `reason` 코드. `live_objects`의 `kind`는 `evaluated_kinds` 안에 있다(미구현·판정 불가 종류는 빠짐). 상태는 살아 있는 두 가지뿐이다(FAILED·INVALIDATED·EXPIRED·OBSERVATION_ENDED는 싣지 않음). 지금 생산자의 재생(`pattern-followup.js`)은 `UP`·`DOWN`만 내고, `NEUTRAL`(도지)은 부품이 받는 값이라 허용한다.
- **구간 증거**: `support`·`resistance`는 가장 가까운 활성 구간 경계까지 마지막 완결 종가 대비 bp(구간 안이면 0). 실제 구간이 없으면 `NO_ACTIVE_SUPPORT`·`NO_ACTIVE_RESISTANCE`와 null(부품은 이것만 「가깝지 않음 = false」로 읽는다). 원천 미수령·입력 오류·가격 미확인이면 다른 사유와 null이고, 그때 `inside_zone`·`has_upper_resistance`도 **둘 다 null**이다. 두 불리언은 모든 유효 구간을 검사했을 때만 true/false이고, 그때 null 거리의 사유는 `NO_ACTIVE_SUPPORT`·`NO_ACTIVE_RESISTANCE`뿐이다(어댑터가 검사).
- **행 사유** `reason`: 행 전체 판정 불가(`SOURCE_MISSING` 입력 없음 · `EVALUATION_DAY_MISMATCH` 입력 평가일 다름 · `SESSION_GAP` 평가일 봉 미완결·거래일 누락 · `PRICE_UNCONFIRMED` 종가 미확인 · `PATTERN_SOURCE_MISSING` 도형·평가 종류 없음 · `INVALID_GEOMETRY` · `RULE_PROFILE_PENDING` · 입력이 준 사유) 또는 일부 종류만 판정 불가(`PARTIAL_PATTERN_INPUT`; 이때는 두 목록이 있고 판정 가능한 종류만 담김). 패턴 쪽이 판정 불가여도 구간 쪽은 따로 채워질 수 있다(예: `INVALID_GEOMETRY` 행의 `support`). 구간 사유: `NO_ACTIVE_SUPPORT` · `NO_ACTIVE_RESISTANCE` · `ZONE_SOURCE_MISSING`(구간 조회 불가) · `ZONE_INPUT_INVALID` · `PRICE_UNCONFIRMED` · 행 사유와 같은 코드.
- `Result.asOf = asOf`(생산자 필드 이름, 값은 평가일). STALE 규칙은 다른 구역과 같다. 생산자의 공개 청중 답 `{reason: 'PRIVATE_ONLY'}`은 팩에 싣지 않는다(실리면 `SECTION_INVALID`).
- 어댑터 검사: `asOf`, 행 배열, `company_id` 유일, 행 사유 형식, 두 목록이 함께 null(그때 행 사유 필수)이거나 함께 배열, `evaluated_kinds` 오름차순·중복 없음, `live_objects`의 종류·방향·상태, 거리 칸(bp ≥ 0 XOR 사유), 두 불리언이 함께 null(그때 두 bp 모두 null)이거나 함께 불리언.
- Main 결정(#437 7503015699)과의 차이 — 병합된 생산자를 따랐다: 행에 `reason` 칸이 있고, 판정 불가 행의 두 목록은 빈 배열이 아니라 null이며, 최상위 기준일 필드 이름은 `evaluation_day`가 아니라 `asOf`다.

## 6. 공급처 교체 자리 (supplier swap)

```
supplier = { boundary, priceSource, ready(): null|사유, session(): 번호|null,
             connect(): Promise, disconnect(), fetch(section, params, signal): Promise<구역 값> }
```

- 지금 둘: `kisSupplier({kisPrivate, client})`(오너 비공개, `IS2.kisPrivate`와 그 `createClient` 결과) · `syntheticSupplier(pack)`(합성 팩).
- 나중에 공개 가격 공급처는 같은 `fetch`로 **같은 구역 모양**을 돌려주면 된다(경계 `PUBLIC_RELEASE`, 가격 출처 `PUBLIC_CENTRAL_V`). 계산 부품과 화면은 바뀌지 않는다. 지금은 연결점이 이 경계를 알아보되 `LOCKED PUBLIC_SUPPLIER_NOT_APPROVED`로 막는다. 오너가 공개 가격을 승인하면 바뀌는 것은 ① 어댑터의 승인 경계 목록, ② 그 경계일 때 청중 표지 규칙, ③ 각 부품의 공개 분기(예: `private-market-phase.js`의 `PRIVATE_ONLY`)뿐이다.
- 공개 공급처는 비공개 값을 다시 쓰지 않는다. 비공개 값은 비공개 저장소·Worker·이 RAM에만 있다.

## 7. 합성 팩

- 위치: `implementation/src/investment_system/product/web_app_scope_parts/private-pack-synthetic.js`의 `syntheticPack()`(node 전용). 팩 JSON 파일은 커밋하지 않고 **실행 중에 만든다**: 채워진 보유 장부 모양이 저장소 내용에 들어가면 자율 관문 A의 기기 보유 보호 검사(`autonomy_gate_a_guard.py`)가 거절하기 때문이다(#721). 아래 모양은 이 함수가 돌려주는 객체의 모양이다.
- 모양: `{schema:'scope-hookup-pack/1', data_kind:'SYNTHETIC', data_label:'합성 자료 · 실제 값 아님', boundary:'SYNTHETIC', price_source:'SYNTHETIC', generation_id, evaluation_day, sections:{<10개 구역>}}`. 모든 값은 지어낸 것이다: 발행사 `SYN001`~`SYN006`, 섹터 `SYN-SECTOR-A`, 날짜는 2099년 연속 달력일(실제 거래일이 아님), 지수는 100 기준. `technical_indicators`는 열 8개(DC-58 다섯 + `efficiency10.ratio`·`beta.beta.market`·`divergence.rsi`), `pattern_rows`는 병합된 생산자 `patternRows`를 합성 입력(마지막 3일, 종류 `BOX`·`CUP`)에 돌린 출력이다.
- 화면 만들기: `createHookup({supplier: syntheticSupplier(pack), now: () => Date.parse(pack.evaluation_day + 'T23:59:00Z')})`. `now`를 고정하지 않으면 2099년 날짜라 `FAILED SECTION_INVALID`(미래 평가일)가 된다 — 실수로 실화면에 섞이지 않게 하는 장치다. `signedIn:false`로 NOT_SIGNED_IN, 구역을 지우면 NOT_PUBLISHED, `now`를 늦추면 STALE을 볼 수 있다.
- 합성 팩으로 확인한 결과(node 시험): 시장 위치 `RISING`·`EARLY`, 순환매 `ROTATING`(이전 `EARLY` → 현재 `MID`), 레이더 4선, QGV 상세 `per` 시장 유효 5곳, 보유 종가 2개 RAM 덧씌우기.
  - `technical_indicators`: 6행. `SYN006` 행 사유 `SERIES_UNBOUND`(8칸 모두 null + 같은 사유), `SYN004` 3개월 수익률 0(값), `SYN002` 12개월 `HISTORY_SHORT`, `SYN003` 유동성 `TRADE_SCOPE_UNCONFIRMED`, `SYN005` 효율비 `ZERO_DENOMINATOR`. 3개월 수익률 시장 순위 `SYN001`~`SYN005` = 1·5·2·4·3(`SYN003`·`SYN005` 동점은 ID 순), 상위 % 20·100·40·80·60, 분포 구간 합 5.
  - `pattern_rows`(`patternFilter`로 읽음): 상승 상자 형성 중 `SYN001`·`SYN003`, 확인 관찰 중 `SYN002`, `SYN003`은 하락 상자도 동시 형성. 지지 가까이 = `SYN001`만 true(300 bp), `SYN004`는 `ZONE_SOURCE_MISSING`으로 null. 위쪽 저항 없음 = `SYN001`·`SYN002` true, `SYN003` false(400 bp 위 저항). `SYN005` `SESSION_GAP`, `SYN006` `SOURCE_MISSING`. 상승 상자(ANY) 충족 3 / 평가 가능 4 / 전체 6.
- **합성 팩은 게시되지 않는다**: `build_scope_preview.py`는 `PUBLISHED_PARTS`와 `PUBLISHED_UNLOADED_PARTS`만 Pages에 복사하고, 묶음은 `web_app_scope/`만 읽는다. `private-pack-synthetic.js`는 어느 목록에도 없고, 그 이름(과 `scope-part-` 붙인 이름)은 가드 `ALLOWED_NAMES`에 없어 산출물에 들어가면 `unexpected_entries`로 거절된다. 어댑터 `private-hookup.js`는 2026-12-06부터 `scope-part-private-hookup.js`로만 게시·고정된다(원래 이름은 여전히 거절). `tests/test_scope_private_hookup.py`가 확인한다. 어댑터와 합성 팩에는 Worker 경로·KIS 표지·비공개 스키마 이름이 없다(같은 시험).

## 8. 후속 작업 (이 PR에 없음)

비공개 저장소·Worker·가드 규칙·CSP를 바꾸는 일이라 각각 따로 PR·승인이 필요하다.

| # | 할 일 | 어디 | 승인 |
|---|---|---|---|
| P1 | **완료(2026-12-06)**: `kis-private.js`에 `ROUTE.pack`과 `PARTS.pack`(질의는 `?population=operating` 하나, 종목 없음), `validatePack`(`screen-population-pack/2`·`OWNER_PRIVATE`·`operating`·세대·평가일·기업 표 열과 같은 길이의 행; `hookup_sections`는 있으면 객체) 추가. 클라이언트 `get('pack')`은 이 검사를 공통 객체 검사보다 먼저 하므로, 이 검사를 통과하지 못한 200 답(JSON null·배열·문자열·읽을 수 없는 본문 포함)은 넘기지 않고 `SECTION_INVALID`로 실패한다(`KIS_SERIES_INVALID` 아님; 값·경로를 오류에 싣지 않음, 기록 없음). 넘기기 직전에 세션(만료 포함)을 다시 확인해 그사이 로그아웃·재로그인·만료면 `CANCELED`(2절). 요청 모양·인증은 기존 경로와 같다(Bearer만, `credentials:'omit'`, `cache:'no-store'`, `referrerPolicy:'no-referrer'`, `redirect:'error'`, 클릭 로그인 뒤에만, 이전 세션의 읽기는 보내지 않음). Worker에 경로가 없으면 404 `ROUTE_NOT_FOUND`, 팩이 없으면 `KIS_SERIES_NOT_FOUND`(→ `NOT_PUBLISHED`), 코드 없는 404는 `UPSTREAM_UNAVAILABLE` — 모두 `FAILED`이고 RAM에 남지 않는다. `PAGES_PRIVATE_EXCEPTIONS['kis-private.js']` 경로에 `/kis/pack` 추가·해시 재고정, `tests/test_private_boundary_static.py` 경로 고정 갱신. 스키마 목록은 그대로(`kis-qgv/2`는 판독기가 쓰지 않음). 배포된 Worker의 경로는 비공개 #63(D4 대기) | 공개 저장소(가드) | 묶음 A 승인 범위(DC-109) |
| P2 | **완료(2026-12-06)**: `REUSED_SCRIPTS`에 `kis-private.js`(`sec-qgv2.js` 뒤, 게시 부품·`app-scope.js` 앞), `PUBLISHED_UNLOADED_PARTS`에 `scope-part-private-hookup.js`(합성 팩은 게시하지 않음; 화면 결선 C1에서 `PUBLISHED_PARTS`로 옮기고 script 줄 추가). `app-scope.html` CSP(DC-109 항목 2, 묶음 A 3절 값에서 시험이 쓰지 않는 값을 뺀 좁힌 값): `default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self' https://private-investment-history.kco994553.workers.dev; img-src 'self' data:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`. `oauth2.googleapis.com`과 구글 로그인(GIS) 세 곳은 새 화면이 로그인 스크립트를 불러오지 않고 시험도 쓰지 않아 뺐다(좁힘, 6절 Q7); 화면에서 로그인을 붙일 때 3절 승인 범위 안에서 다시 넣는다. 가드 최소 예외(묶음 A 3절 가드 항목 3): `example_preview_boundary`의 `workers.dev` 거절은 그대로이고, `app-scope.html`의 고정 CSP 속성 `content="<EXAMPLE_PREVIEW_CSP>"` 한 곳(정확히 한 번)만 건너뛴다. 페이지의 다른 자리(주석·script src·다른 meta·제목·CSP 사본)와 `app-scope.js`·`app-scope.css`·다른 페이지는 여전히 거절 (`tests/test_pages_artifact_guard.py` `test_worker_origin_is_allowed_only_once_inside_the_page_csp_meta`). `kis-qgv/2`는 예외 스키마 목록에 넣지 않았다: `validatePack`은 `rank_source`를 검사하지 않아 `kis-private.js`가 그 이름을 쓰지 않는다 | 공개 저장소(가드·빌드) | DC-109 항목 2 |
| P3 | 운영 팩에 `hookup_sections`(`market_snapshot`, `valuation_rows`, `stat_radar`, `peer_comparisons`, `quotes`, `technical_indicators`, `pattern_rows`) 추가 — 키 없는 view 생성 단계에서 생산, 시장·섹터·발행사 계열은 100 기준 재기준(5.2), 팩 판 올림 | 비공개 저장소 `kis-stock-publish` + Codex 생산자 계약 | 팩 계약 PR(Codex) + 비공개 워크플로 PR. 크기 상한 1,800,000 B 재측정 |
| P4 | `stat_radar` 가격 세 축(`price_stability`, `drawdown_defense`, `relative_strength`)과 중앙값 표, `peer_comparisons` 범위별 평균의 생산자 | Codex(연구 모듈) → P3 | — |
| P5 | `valuation_rows.personal` 7개 조합 사전 계산(`score_personal_multiples`)과 `multipleView` 연결 | Codex → P3 | — |
| P6 | `technical_indicators` 생산자: DC-58 다섯 열(#655 `fixed_technical_values`; 십진수 문자열 → JSON 숫자, 사유 목록 → 첫 코드)과 일일 연구 지표 15종(`technical_daily_trial.calculate`)을 운영 504 명부 순서의 행으로 합치고 순위·상위 %·분포(결정 문서 규칙)를 계산 | Codex(연구 모듈) → P3 | — |
| P7 | `pattern_rows` 생산자: 병합된 `pattern-rows-producer.js` `patternRows`를 같은 평가일·같은 판의 운영 명부로 실행(입력 봉·도형·구간은 비공개 실행기가 고정) | 비공개 실행기(Codex) → P3 | — |
| L1 | **완료(2026-12-09, 로그인 ①)**: `app-scope.html` CSP를 묶음 A 3절 값 안에서 `default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; style-src 'self' https://accounts.google.com/gsi/style; connect-src 'self' https://private-investment-history.kco994553.workers.dev; img-src 'self' data:; frame-src https://accounts.google.com; object-src 'none'; base-uri 'none'; form-action 'none'`로(GIS 세 곳만 더함). `https://oauth2.googleapis.com`은 이 화면의 어떤 코드도 부르지 않아(연결 끊기는 메모리만 지움, 토큰 회수 없음) 계속 뺀다(좁힘, 6절 Q7). 가드 `EXAMPLE_PREVIEW_CSP`·빌드 `CSP`·시험을 같은 값으로, `workers.dev` 예외는 그대로(페이지 CSP 메타 안 한 번). 로그인 버튼(②)은 자문 세션 | 공개 저장소(화면·가드·빌드) | DC-109 항목 2 |
| C1 | 화면 결선: 범위·기업·포트폴리오 화면에서 `view.private`를 만들어 부품에 넘김(`readRadar`, `audience`, `boundary`) | 자문 세션 | — |
| C3 | `qgv-detail.js` `privateDetail`이 합성 경계에서 `multipleView.price_source 'SYNTHETIC'`도 받도록(지금은 `KIS`만) | 자문 세션 | — |
| O1 | 공개 가격 공급처(`PUBLIC_RELEASE`) 승인 여부와 시기 | 오너 | 오너 결정 |

예산은 묶음 A 그대로다: 범위 화면은 팩 1회(세션당), 기업 화면은 팩 + `company_prices` 최대 2회, Worker 5초 간격·1분 12회 공유.

## 9. 공급처 고르기와 시험용 합성 주입 (2026-12-06)

- **고르는 곳은 한 곳**: 화면은 `createHookup({supplier})`의 인자 하나로 공급처를 정한다. 공개 화면은 `supplier` 없이(`null`) 만들어 `audience 'PUBLIC'`·모든 구역 `LOCKED PUBLIC_AUDIENCE`, 오너 비공개는 `kisSupplier({kisPrivate: IS2.kisPrivate, client})`(`client`는 `IS2.kisPrivate.createClient(...)`, 옛 화면과 같은 방법). 부품과 화면의 다른 곳은 `view.private`만 받고 공급처를 다시 고르지 않는다.
- **화면 코드는 시험 전용 전역을 읽지 않는다**: `window.__…` 같은 시험 표지, URL 질의·해시, 저장소 값으로 공급처를 바꾸는 분기를 두지 않는다. 합성 공급처(`syntheticSupplier`)와 합성 팩 모듈(`private-pack-synthetic.js`)은 게시되지 않으므로 실화면에는 처음부터 없다.
- **시험의 합성 주입**: 브라우저 시험은 페이지 스크립트보다 먼저 도는 init script(예: Playwright `page.addInitScript`)로 페이지가 `createHookup`에 넘길 **같은 입력**을 바꾼다 — 예: `IS2.kisPrivate`·`createClient` 자리를 시험이 만든 가짜(합성 팩을 돌려주는 `send`)로 미리 정의하거나, 시험 서버가 `scope-part-private-hookup.js` 요청에 합성 공급처를 묶은 시험용 사본을 준다. 어느 쪽이든 화면 코드에는 분기가 없고, 바뀌는 것은 화면 밖(시험이 만든 객체·응답)뿐이다. 합성 팩은 시험 안에서 `syntheticPack()`으로 만들고(커밋된 팩 파일 없음, 7절), `now`를 팩 평가일로 고정하지 않으면 2099년 날짜라 `FAILED SECTION_INVALID`가 된다.
- **node 시험**: `private-hookup.test.js`는 합성 공급처 외에 실제 `kis-private.js`를 `kisSupplier`에 넣고 가짜 `send`로 팩 1회 읽기, 404(`ROUTE_NOT_FOUND`·`KIS_SERIES_NOT_FOUND`) `FAILED`, 다른 스키마 팩 `FAILED SECTION_INVALID`를 확인한다. `tools/web_app_kis_private_node_test.js`는 팩 요청 모양·인증·실패 코드·기록 없음을 확인한다.
