# 금융 표시 명단과 참조 모집단

운영 504명부에서 고정된 금융 증권만 표시한다. 동일 평가일의 두 생산물은 따로 보관한다.

| 모형 | 백분위 참조 | 산출 순위 |
|---|---|---|
| sector-qgv-default/0.1.0 | 운영 명부 안의 같은 섹터·회계 유형 | 운영 모집단 |
| sector-qgv-default/0.2.0 | 전체 시장 후보의 같은 섹터·확인된 회계 유형 | 표시 금융 집단 |

전체 시장 판은 finance-cohort 작업에서 별도 reference 파일의 바이트 해시와 reference_population의 universe_id, universe_version, valuation_date, as_of, 정규 JSON sha256을 요구한다. 운영 snapshot과 cohort도 별도로 고정한다. cohort에는 정렬한 운영 증권키 배열의 display_members_sha256과 display_financial_count가 필요하다. 참조 입력을 생략하면 운영 판이다. 두 판 모두 같은 시각에 알려진 증거만 사용한다.

참조 입력에서 확인된 유형은 template_status=CONFIRMED이다. 가배정·결측은 제외한다. 중복 발행사는 증거가 있는 대표 한 건만 사용하고, 섹터·회계 유형·요인별 유효 발행사 수 valid_n이 20 미만이면 그 요인은 null이다. reference_count는 입력 모집단 전체 행 수다. 참조에 없는 표시 증권도 유효한 자체 입력을 갖추면 같은 집단 분포에서 평가한다. 참조 범위 밖 값은 백분위 0 또는 100으로 제한한다. rank_scope가 표시하는 집단 안에서만 순위를 읽는다.

12/11 대사에서는 두 판을 분리해 금융 V·종합의 유효·미산출·주 사유별 합계를 각각 표시 명단 수에 맞춘다. 참조집단 유형 수, 유효 재무 입력 수, SEC endpoint별 추가 요청 견적은 Main이 고정한 비공개 후보·보관 재고에서 중복 제거한 발행사로 센다. 공식 산식과 공통 시장 순위에는 적용하지 않는다.

## 12월 8일 전 섹터 재고 견적

비공개 실행기의 `issuer_inventory(sic_row, companyfacts, submissions, as_of)`는 CIK 하나와 고정 SEC 자료를 받는다. SIC 표에는 cik, sic, observed_at을, 각 보관 응답에는 body(바이트), sha256, acquired_at, reusable(기준일 재사용 판정)을 준다. 응답이 없으면 None이다. 실행기는 표와 명부의 해시를 영수증에 고정한다. 미래 관측은 제외하고 해시·발행사가 다르면 중단한다.

섹터는 책 모형의 섹터 식별자를 쓴다. 이 파일의 정확 SIC 대응과 공개 화면의 하위 산업 배정은 별도 계약이다. 혼합 업종, 미검토 SIC, 두 출처의 SIC 충돌은 별도로 센다. 보험중개는 섹터까지만 배정한다. 계정명 후보만 보이거나 시장가격·주식 기준·공시 기간이 맞지 않으면 유효 요인으로 세지 않는다. valid_factors는 현재 연결된 입력으로 계산 가능한 요인이다. 빈 목록만으로 원천 공시 결측을 판정할 수 없다.

실행기는 대표 증권을 고른 고유 발행사마다 한 행을 전달한다. 같은 발행사의 나머지 연결 증권 수는 representative_duplicates로, 검토할 연차 보고서의 고정 식별자는 annual_document_ids로 전달한다. all-sector-peer-inventory는 전체 발행사 수, SIC 1차 결과, 최종 섹터·회계 유형별 유효 요인 수, 재사용 가능한 응답 수와 경로별 추가 요청 수를 집계한다. 기준일에 재사용 가능한 응답 한 건은 해당 경로 추가 요청 0건이다. 문서가 정해지지 않은 연차 검토는 발행사 수로 따로 표시한다. 추정 결과는 참조 모집단 또는 게시 점수를 변경하지 않는다.

일반 89곳과 표시 금융 68곳의 입력 조사는 비공개 실행기에서 같은 기준일·공시 버전으로 수행한다. 항목별 원인은 동등 태그 미연결, 원천 미기재 확인, 공시 기간·단위·주식 기준 불일치, 계산 규칙상 미산출, 증거 미확인으로 구분한다. 접수번호·공시일·단위·기간·연결 범위까지 일치한 대체 태그만 재계산한다. companyfacts에서 찾지 못하고 연차·주석을 확인하지 못한 경우는 미확인으로 남긴다. 항목별 중복 건수와 발행사별 주 사유를 따로 센다. 공식 23.1 영향은 같은 입력일·같은 모집단으로 기존 판과 후보 판을 격리 실행해 입력·요인·축·종합·순위 변경 및 새 순위 진입을 각각 고유 발행사로 센다. TARGET 별칭과 복수 증권은 발행사 합계에 한 번만 포함한다.

## 표시 입력과 동료 부족의 중복 대사

`finance-cohort`의 `coverage[축].missing_factor_coverage`는 Q·G·V·종합이 비어 있는 표시 증권을 각각 한 번씩 센다. 산출 건수와 아래 다섯 칸의 합은 표시 명부 건수와 같다. 운영판과 확대판 각각의 고정 참조 모집단에서 계산한다.

| 칸 | 판정 |
|---|---|
| unclassified | 유효한 유형·배정이 없어 검사할 요인 집합을 정할 수 없음 |
| display_only | 표시 증권의 필수 요인 원값이 하나 이상 null이고 모든 필수 요인의 유효 동료가 20곳 이상 |
| peers_only | 표시 증권의 필수 원값은 모두 있고 적어도 한 필수 요인의 유효 동료가 20곳 미만 |
| both | 필수 원값 누락과 유효 동료 부족이 모두 있음. 두 조건은 서로 다른 요인에서도 발생 가능 |
| neither | 두 요건은 충족했지만 값이 비어 있음. 대표 증권 또는 종합 게이트 등은 기존 사유에서 확인 |

원값 0은 관측값이다. 원값 null은 입력·기간·범위·산식 검증을 거친 결과이며, SEC 원천의 부재 여부는 공시 증거로 따로 판정한다. 종합은 해당 모형의 필수 요인을 함께 검사한다. 다섯 칸은 두 요건의 교차 집계이고, 기존 주 사유와 중복 진단에는 게이트를 포함한 전체 사유가 남는다.

표시 원인 판정에는 동일 평가일의 companyfacts와 수용 가능한 입력을 맞춰야 한다. 예를 들어 보통주자본과 보통주 ROE를 조사할 때는 보관 SEC 자료에서 해당 구성값을 읽도록 만든 기존 입력 연결 수정본을 비교 대상으로 쓸 수 있다. 그 PR의 11/4 회복 건수는 12월의 표시 명부·전체 시장 참조 건수와 기준이 다르다. [기존 입력 연결 수정과 합성 시험](https://github.com/kco994553-star/Investment-System1/pull/527)
## 12월 5일 결정 · 전 섹터 참조와 단계별 대사

Main의 비공개 실행기는 운영 명부 전체에 `mode=all-sector-cohort`를 사용한다. 0.2.0의 참조 단위는 평가일에 같은 책 섹터와 회계 유형이 모두 확정된 고유 발행사다. 참조 스냅샷은 고유 발행사당 한 행, 표시 스냅샷은 운영 명부의 증권당 한 행이다. 표시 바인딩에 `display_count`와 `display_members_sha256`을 넣는다. 참조 스냅샷의 식별자·판·평가일·관측 시각·정규 JSON 해시를 `reference_population`에 고정한다. 유형 보류 행에는 `assignment_reason`을 둔다. 분류의 유효 날짜를 지난 배정도 제외한다. 후보 수, 적격 발행사 수, 제외 사유와 요인별 유효 수는 `sector-receipt.json`에서 확인한다. 20곳은 요인별 유효 발행사 수의 하한이다. 순위 대상은 표시 명부다. 같은 발행사의 두 유효 배정에서 섹터나 유형이 다르면 REFERENCE_CLASSIFICATION_CONFLICT로 중단한다. 참조 배정이 보류 또는 만료되면 해당 표시 행도 사유와 함께 비운다.

* `phase=QG`는 Q와 G 관측만 읽는다. V·종합·종합 순위는 비워 두고 단계 대기 사유를 기록한다. `issuer_research_inputs`로 보관 SEC 자료에서 발행사별 재고 행과 요인 관측을 함께 얻는다. 원문·관측은 비공개 실행기에 두고 인계는 건수만 한다. `issuer_inventory`의 기존 반환 형식을 유지한다. 42e7c67d 이후 SIC 39개 코드의 분류와 금융 유형의 보통주 자본 요인 2개가 달라져 고정 판을 바꿀 때 건수를 다시 집계한다.
* `phase=QGV`에는 최종 독립 대사와 시장 가격 파일이 필요하다. job의 `final_reconciliation`, `market_prices`, `price_clearance`는 각각 path와 sha256으로 지정한다. Main은 최종 대사 완료 뒤 확인한 영수증에 `status=FINAL_RECONCILED`, 평가일, `display_sha256`, `reference_sha256`, `final_reconciliation_sha256`, `market_prices_sha256`을 고정한다. 가격 파일은 증빙 고정에 사용한다. 계산은 스냅샷의 요인 관측을 사용하며 작업은 참조·표시 스냅샷과 두 파일의 해시를 대조한다. 가격·주식 기준을 검증할 수 없는 요인은 계속 null이다.

기존 공개 하위 산업 사전 #637의 정확 SIC 중 일반 회계를 뒷받침하는 39개 코드에 대응을 추가했다. 실제 발행사 증가는 기존 후보 교집합에서 검산한다. `sic-review-queue`는 해시로 고정한 histogram(코드별 sic·issuers와 unreviewed_issuers 합계)을 받아 발행사가 많은 순서로 정렬한다. 같은 건수는 코드 오름차순이다.

6798은 부동산 운영과 모기지 금융을 함께 포함하고 6282는 자문과 자산운용을 함께 포함한다. 유형별 주 사업 검토가 끝난 경우 `activity_review`로 고정 SEC 문서와 검토 결정을 전달한다. decision은 body·sha256·acquired_at·reusable이며, 본문에 cik·sic·accession·source_sha256·reviewer·locator·status·primary_activity 및 선택 만료 시각 valid_until을 둔다. sec_document는 같은 CIK·접수번호와 body·sha256·available_at을 제공한다. 판정은 각각 EQUITY_REIT_PROPERTY_OPERATIONS, MORTGAGE_REIT_FINANCING, CLIENT_ASSET_MANAGEMENT_FEES다. 혼합 사업 또는 증거 공백은 미확정으로 남긴다.
