# 기업 재무 추세와 회사 전망 부품 A

`IS2ScopeParts.companyFinancialCharts`의 `await load(view)`는 탭 진입 때 후보 통합 파일 `company-financial-charts.json` 하나를 읽는다. `view.fetch`는 표준 Fetch Response를 반환한다. 첫 생산·게시 전에는 합성 Response로 연결 시험을 한다. 요청 실패·형식 오류·압축 전 UTF-8 1,800,000 B 초과는 null이다. 한 번 읽은 결과를 보관한 호출자가 `company(doc, issuerId)`로 화면 값을 꺼낸다.

- `UNAVAILABLE`은 파일 확인 실패 또는 CIK 미확정이다. `OUT_OF_SCOPE`는 유효한 명부에 발행사가 없는 경우다. 성공은 `{status:'READY', as_of, trends, guidance}`다. 각 구역은 `{status,reason,rows}`다. 수집 전은 NOT_COLLECTED, 원천 확인 실패는 UNAVAILABLE, 확인된 구역은 READY다. 표의 행 순서는 생산자가 정한다.
- 통합 파일은 schema=company-financial-charts/1, as_of(UTC), population_id, population_version, roster_day, roster_sha256, issuers를 갖는다. issuers에는 **해당 명부의 모든 연결된 발행사**를 10자리 issuer_id당 한 번 넣는다. 첫 모집단은 운영 504다. 명부에 있는 발행사의 모든 자료가 수집 전이어도 두 구역의 상태를 적는다.
- trends.rows는 FY·단독 FQ의 revenue, diluted_eps, operating_margin, fcf, fcf_margin, roic 관측값을 담는다. 각 행에 frequency, period_basis, fiscal_period(start/end), scope, unit, currency, value, reason과 evidence_refs(accession, sha256, published_at)가 있다. 정정 판과 주식·분할 기준은 생산자의 행 메타데이터로 그대로 전달한다. 누적값 차감·환산은 생산 단계다. FQ ROIC의 period_basis는 TTM이며 해당 기간의 평균 투하자본 근거를 확보해야 한다. 결측은 null과 사유를 표시하고 실제 0은 0으로 둔다.
- guidance.rows는 #677의 발행 당시 전망 형식을 사용한다. 같은 기준으로 짝지어진 실제치만 BELOW/WITHIN/ABOVE로 전달한다. 양 끝은 WITHIN이다. 발표 전 또는 비교 기준 불일치는 actual=null, actual_published_at=null, 실제 근거 참조 null과 생산자 사유를 보존한다. 발행사 동일성, 근거 참조·시각과 범위 분류를 판독 시 대조한다. 인용문·원문 해시, 수정 이력과 회계 기준 일치 여부의 실증은 생산 단계에서 확인한다. 실제 전망 자료는 AI 예약 단계 이후다.

합성 입력 예와 실행 명령은 `node --test company-financial-charts.test.js`에 있다. 화면 연결·게시 전 Main과 파일명 및 공개 생산 입력을 확정한다.

[기업 계약 #669](https://github.com/kco994553-star/Investment-System1/pull/669) · [전망 형식 #677](https://github.com/kco994553-star/Investment-System1/pull/677)

## 경쟁 성장 비교

`company(...).growth`는 같은 공개 파일의 선택 필드다. 이전 파일에서는 NOT_COLLECTED와 GROWTH_COMPARISON_PENDING을 돌려준다. READY일 때 매출·희석 EPS·영업이익·FCF마다 회사의 3년 CAGR(%), 결측 사유, 자료 판, 평가일과 다음 네 비교값이 함께 있다.

네 집단 모두 같은 유효 동료에서 구한 `median`과 `mean`을 담는다. `company(doc, issuerId)`는 중앙값, `company(doc, issuerId, 'MEAN')`은 산술평균을 네 집단과 네 지표 전체에 적용한다. 반환된 각 비교값에 statistic·value·분모를 함께 두며 표본 미달 또는 비공개 값은 두 통계 모두 null이다. 같은 유형 평균도 이 MEAN 보기에서 확인할 수 있다.

| 비교 | key |
|---|---|
| market | operating |
| sector | 유효 섹터 ID |
| subindustry | 유효 하위 산업 ID |
| same_type | 평가일의 확정 대표 유형 |

생산자는 평가일까지 공개된 같은 연결·통화·주식 기준의 4개 연간 SEC 자료를 확인하고 양의 FY0·FY−3에 대해 `100*((FY0/FY−3)^(1/3)−1)`을 구한다. 비양수·흑자/적자 전환·기간·입력 결측은 사유를 붙인 null이다. 평가일은 명부·분류 기준과 맞고, 각 비교군에서 대상 자신과 중복 발행사를 제외한다. `eligible`은 비교군 대상 수, `n`은 해당 지표 유효 수다. 0~4곳이면 PEER_COUNT_LT_5로 해당 선만 비운다. 분류나 유형이 미확정이면 해당 key·모집단 수·값이 null이다. 값이 없는 산업선에 섹터 값을 대입하지 않는다. 경쟁사 지정 평균은 기존 계약의 REL_SOURCE_PENDING 자리로 유지한다.

공개 growth의 원천은 SEC_FY_CAGR_3Y로 고정한다. 가치 유형 판정 또는 가격 근거가 필요한 유형 비교는 공개 섹션에서 `key:null, reason:PRIVATE_ONLY`와 null 수치로 보낸다. 유형 비교가 민감한 경우에도 시장·섹터·산업을 개별 제공할 수 있다. 가격 파생 지표·레이다 값은 인증된 RAM 판독 경로에서만 전달한다.

## 연도별 성장선

기업 화면은 `annualGrowth(doc, issuerId)`에서 매출·희석 EPS·영업이익·FCF의 **이 기업, 하위 산업, 섹터, 운영 시장** 네 선을 얻는다. 요청을 추가하지 않는다. 같은 유형 비교는 기존 요약 API에서만 제공한다. 이전 파일에서 연간 입력이 없는 지표는 ANNUAL_GROWTH_PENDING이다.

- 생산자가 같은 기준의 연결 연간 SEC 값으로 연속 4개 회계연도의 발행사별 지수 `100 × FYt / FY0`를 구한다. 표기 연도는 회계기간 종료일의 연도다. 첫 해가 양수여야 100에서 시작한다. 기준값이 0·음수 또는 미확인이면 그 기업의 네 점을 null과 사유로 둔다. 양수 기준 뒤의 0·음수는 그대로 표시한다.
- 비교군은 명부 기준일의 실제 분류로 고정하고 대상 발행사와 중복 발행사를 뺀다. 각 점은 그 연도에 유효한 **개별 발행사 지수의 중앙값**과 유효 n이다. 5곳 미만인 점만 null이다. 미배정 집단은 key·name·n 모두 null이며 해당 분류 사유를 쓴다. 점마다 보고기간 말과 최신 사용 근거의 공개시각을 기록한다(집단은 유효 성분의 최댓값). 생산자는 기준시각까지 공개된 원문 판만 쓴다. 연도는 과거 시점의 투자 가능성을 나타내지 않는다.
- 범례는 실제 회사명 또는 기준일 분류 표시 이름(name)과 지표별 3년 CAGR·cagrN·cagrReason을 함께 쓴다. 집단 CAGR은 **기존 같은 집단의 개별 적격 3년 CAGR 중앙값**이다. 연도별 n과 CAGR 유효 n은 서로 다를 수 있으며 선 양 끝을 사용해 CAGR을 다시 만들지 않는다. 호버에는 해당 점의 value·n·reason을 사용한다.
- 자료 형태는 각 성장 지표 행의 선택 필드 `annual:{years:[…],lines:{company,subindustry,sector,market}}`이다. 각 선은 `key,name,points`, 연도순 점은 `value,reason,n,period_end,known_at`이다. 원천 파일의 1,800,000 B 상한은 연간 확장에도 적용된다. 운영 전체 자료의 압축 전 실측 및 생산 형식은 첫 생산 시 확인해야 한다.
