# SEC 발행사 SIC 입력 계약 v2 · 나라 필터

Main은 동일 SEC submissions 회차로 `sec-issuer-sic/2`를 만든다. [v1의 파일 형식, 필드, 정렬, 원문·멤버 해시, 시각 및 완료 검증](SEC_ISSUER_SIC_V1.md)을 유지하고 manifest의 schema_version을 갱신한다. 범위와 SIC 표기는 아래 v2 규칙을 우선 적용한다. 아래 세 지리·서식 키는 모든 발행사 객체에 필수다. 값이 있는 문자열은 대소문자와 표기를 그대로 복사하고 원천 키 부재, null, 빈 문자열 및 공백뿐인 값은 JSON null로 기록한다. 회사 이름, 우편 주소, 거래소, DR 또는 SIC를 대체 근거로 쓰지 않는다.

| 발행사 열 | 같은 SEC 원문 안의 위치 | 의미 |
| --- | --- | --- |
| incorporation_code | stateOfIncorporation | 설립 주 또는 국가의 EDGAR 원문 코드 |
| business_address_code | addresses.business.stateOrCountry | 사업장 주소의 EDGAR 원문 코드. 본사 소재지 필터에 쓰며 우편 주소와 구분한다. |
| recent_reporting_form | filings.recent.form | 아래 규칙으로 선택한 최근 제출 서식의 원문 종류 |

**최근 서식 선택.** 같은 filings.recent 배열의 form, acceptanceDateTime, accessionNumber를 같은 위치로 묶는다. 발행사 observed_at까지 접수된 10-K, 10-Q, 8-K 또는 20-F, 40-F, 6-K를 대상으로 하며 각 서식의 /A도 포함한다. 접수 시각 내림차순, 동률이면 accessionNumber 내림차순으로 첫 서식을 택한다. 정렬에 필요한 배열의 길이나 대상 서식의 시각·접수번호가 잘못되어 선택을 확정할 수 없거나 적격 서식이 없으면 null이다. 최근 묶음만 사용하며 추가 공시는 요청하지 않는다. 이 값은 제출한 서식 계열의 근거다.

**코드 사전.** 두 지리 코드는 각각 독립적으로 같은 버전의 EDGAR 주·국가 코드 사전에서 조회한다. 원천 코드와 사전 버전을 결과에 보존한다. CA와 DE는 각각 미국 캘리포니아와 델라웨어다. 코드에 ISO 국가 약어를 임의 적용하지 않는다. 미등재 코드는 미대응, 원문 null은 누락이다. 미국 기업용 서식과 해외 기업용 서식은 위 두 서식군으로 판정하고 null은 미확인으로 둔다. 나라 정보는 시장 → 섹터 → 하위 산업 → 기업과 독립된 꼬리표·필터다.

## 수록 범위와 SIC

같은 submissions 회차에서 공백 외 문자가 있는 SEC 종목코드가 하나 이상인 발행사만 수록한다. 거래소 누락·배열 길이 차이는 v1의 위치별 짝짓기 규칙을 적용한다. 거래소 또는 SIC가 없어도 유효한 티커가 있으면 수록하고, 빈 티커는 상장 쌍으로 세지 않는다. `issuer_count`, `listing_count`, `missing_sic_count`, `no_listing_count`는 출력 행 기준이다. 완료본의 `no_listing_count`는 0이다. 티커가 없어 제외한 고유 발행사 수는 `collection.excluded_no_ticker_count`로 따로 기록한다.

각 행에 `sic_raw`를 둔다. SEC의 원문 SIC 문자열을 공백과 선행 0까지 그대로 복사하며, 원천 키 부재 또는 null이면 null이다. 숫자형으로 강제 변환하지 않는다. `sic`은 분류용 문자열이다. 정확한 ASCII 숫자 4자리는 그대로 쓴다. 아래 3자리 원문 5개만 앞에 0 하나를 붙인다. 그 밖의 형식은 `sic=null`로 집계하고 원문 문자열은 보존한다. 정규화한 다섯 코드는 형식 오류 건수에서 제외한다. [SEC 공식 SIC 목록](https://www.sec.gov/search-filings/standard-industrial-classification-sic-code-list)

| SEC 원문 | 분류용 SIC |
|---|---|
| `100` | `0100` |
| `200` | `0200` |
| `700` | `0700` |
| `800` | `0800` |
| `900` | `0900` |

## Manifest와 보관

`manifest.json`의 최상위 필수 문자열 `country_dictionary_version`에 두 지리 코드에 적용하는 사전 판을 한 번 기록한다. 이번 판은 `edgar-countries/2`다. 소비자는 고정한 사전의 판과 일치하는지 확인하고 그 판을 결과에 보존한다. [사전 고정본](https://github.com/kco994553-star/Investment-System1/blob/9ac196e883e9bb39bb974bdd1f76a29fb4573829/implementation/src/investment_system/research/common_classification/edgar_countries_v2.csv)

최상위 필수 객체 `collection`은 수집 방법과 검증 건수를 담는다. 완료 시 #638의 `method`, `request_count`, `min_request_interval_s`, `source_bytes`, `source_member_count`, `skipped_page_member_count`, `skipped_other_member_count`, `exception_counts`, `collector_commit` 및 위 티커 제외 건수를 기록한다. 중단 시에는 `complete=false`와 함께 방법·요청 수·중단 코드·수집 코드 커밋을 남긴다. 원본 묶음·멤버·출력 파일의 해시는 각자의 기존 위치에서 검증한다.

Main은 비공개 `investment-system1-raw`에서 수동으로 수집한다. 오너가 PR 번호와 전체 SHA로 승인한 공개 수집 코드를 그 SHA로 체크아웃하고, 실제 체크아웃 SHA가 승인값과 일치할 때만 실행한다. `collection.collector_commit`은 실제 사용한 공개 수집 코드의 SHA다. 비공개 실행을 정의한 커밋은 영수증에 따로 기록한다. SEC 신고용 User-Agent는 비공개 수집 단계에서만 사용하고, 비공개 릴리스 쓰기 권한은 보관 단계에서만 사용한다.

완료본 `manifest.json`과 `issuers.ndjson`을 생성한 실행에서 회차·완료 표시·수집 코드 SHA·사전 판·집계·NDJSON 해시를 확인한다. 두 파일의 원래 바이트와 SHA-256을 유지해 비공개 사전공개 릴리스에 보관한다. 보관한 두 자산을 다시 읽어 각각의 SHA-256이 생성 시점의 값과 일치하면 같은 릴리스에 영수증을 고정한다. 영수증에는 비공개 실행 ID·시도 번호·워크플로 커밋, 공개 수집 저장소·수집 코드 SHA, 회차, SEC 원본 묶음과 두 파일의 SHA-256, 비공개 저장소·태그·자산 이름을 기록한다. 전달에 공개 산출물이나 저장소 간 Actions artifact 읽기는 사용하지 않는다.

같은 회차·같은 바이트 해시의 검증된 자산은 재사용한다. 일부만 보관된 경우 기존 자산을 먼저 검증한 뒤 누락분만 보관한다. 해시 충돌·미완료·검증 실패는 미인수로 남긴다. 두 자산과 영수증의 검증을 마친 완료본만 전체 시장 집계에 사용한다.

**비공개 대사.** 11/23 고정 STOCK 행에서 유일 연결 CIK의 설립지, 사업장 소재지, 보고 유형을 독립적으로 기록하고 해당 증권의 마스터 DR 표시를 함께 보존한다. 섹터 배정·보통주 증빙과 독립적으로 집계한다. 본사 소재지는 국가별 종목 수 내림차순(동률은 표준 국가 코드 오름차순) 상위 10개, 그 밖의 확인 국가, 미확인으로 나눠 전체 행 수와 맞춘다. 설립지와 사업장의 국가가 모두 확인된 종목 및 고유 발행사를 분모로 불일치 수를 센다. 같은 국가 내 주 차이는 일치다. 해외 서식 발행사는 유일 연결 고유 CIK 기준으로 1회 센다. SEC 전달·고정 해시·별도 실행 승인 전에는 미측정으로 둔다. 회사별 결과는 비공개에만 남기고 공개 인계에는 집계와 링크만 쓴다.
