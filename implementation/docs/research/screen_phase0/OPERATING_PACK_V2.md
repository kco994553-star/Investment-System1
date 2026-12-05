# 운영 팩 screen-population-pack/2

운영 대표 명부 한 세대를 압축 자산 하나로 전달한다. 기업 표와 지수 표는 열 이름을 한 번 싣고 같은 길이의 행 배열을 쓴다. 화면은 생산자가 정한 값, 순위, 분모, 정렬 인덱스, 결측 사유를 읽는다. 자료를 받을 곳은 Main의 비공개 배치다. 공개 PR의 시험 자료는 전부 합성이다.

## Main 배치에서 호출

```sh
python implementation/tools/build_operating_population_pack.py \
  --input "$PRIVATE_INPUT" --input-sha256 "$APPROVED_INPUT_SHA256" \
  --public-classification-version "$CLASSIFICATION_VERSION" --out "$PRIVATE_OUTPUT"
```

`PRIVATE_INPUT`은 아래 키를 가진 로컬 JSON 객체다. 승인된 입력 SHA-256은 키 정렬, 공백 없는 UTF-8 JSON, 마지막 개행 없음 기준이다. 공개 분류 파일이 있으면 그 파일의 판을 전달한다. 불일치 시 생산자는 `OPERATING_PACK_CLASSIFICATION_VERSION_MISMATCH`로 중단한다. 비공개 출력 경로는 Git 작업 디렉터리 밖에 둔다. 검증 후 완성된 gzip을 원자적으로 교체한다. 표준 출력에는 두 크기·두 해시와 절반 초과 여부만 나온다. 같은 인터페이스를 메모리에서 사용할 때는 `research.operating_population_pack.build_pack`과 `encode_pack`을 차례로 호출한다.

| 입력 | 생산자와 결합 조건 |
|---|---|
| `generation` | `generation_id, data_kind, evaluation_day, score_reference_id, classification_version, country_dictionary_version`과 고정된 `companies`, `company_ids_sha256`, `sector_reference`. 명부는 대표 상장 코드 → `issuer_id, security_id, symbol, rank_key, display_name, reporting_form`이다. 명부 해시는 정렬한 대표 상장 코드 배열의 해시다. `security_id`는 과거 종가에 쓰는 영구 증권 ID다. 실자료 표지는 `OWNER_PRIVATE`다. |
| `common` | `ranked_reference`가 발행한 비공개 `kis-qgv/2` 원형. 가격 기준일, 세 축 완비 정책, 공식 동점 규칙, 분류 원문 해시를 확인한다. 표시 키와 원래 순위 키는 구분한다. TARGET 대표는 공식 상장 코드로 연결하고 나머지 별칭은 `rank_aliases`에 둔다. 공통 총점·Q/G/V와 15개 요인 점수 및 사유는 이 패킷에서 가져온다. |
| `classification` | #651의 `operating-classification/1` 이력. 평가일과 공통 패킷의 `calculated_at`으로 당시 알 수 있었던 배정만 고른다. 확인일 포함·종료일 제외이며 검토 공백은 사유와 함께 비운다. 당시에 몰랐던 종료일도 비운다. 출력의 `classification_version`은 공개 분류와 대조할 자료 판이고 `classification_schema`는 이력 형식이다. |
| `sector` | #649의 `financial_cohort(all_sectors=True)` 결과 또는 배치 대기 시 null. `sector_reference`로 전체 시장 후보의 고정 `universe_id, universe_version, valuation_date, as_of, sha256`을 준다. 점수가 있으면 같은 참조 입력, 표시 명부, 발행사·증권, 평가일·분류를 확인한다. 모형은 `sector-qgv-default/0.2.0`, 순위 모집단은 운영, 참조 집단은 같은 섹터·확정 회계 유형의 전체 시장이다. QG 단계는 V·종합·순위가 null이고 QGV 단계는 가격 대사 해시를 요구한다. |
| `technical_roster`, `technical_sources` | #655의 `fixed_technical_values` 입력. 명부는 같은 평가일·기업 집합으로 회사마다 `company_id, series_id, symbol, measures_sha256`을 준다. 소스는 해시 → 지표 문서다. 3·6·12개월 수익률(%), 6개월 변동성(%/일), 6개월 유동성(USD/거래일)의 원래 정밀도와 개별 사유 목록을 유지한다. |
| `index_input` | `close_basis`와 `closes`(영구 증권 ID → 거래일 → 종가 또는 null). #654로 평가 거래일을 포함한 최근 60거래일의 시장·섹터·하위 산업 지수를 만든다. 종가 원문은 팩에 넣지 않는다. 기업의 당일 등락률은 같은 기준의 인접 거래일 두 종가가 있을 때만 제공한다. |
| `price_lights` | 기존 `macro_lights_v1`의 가격 기반 `market`, `credit` 출력. 작은 표에는 이름·자료 기준일·점등 여부·사유만 싣는다. 실제 해제(false), 점등(true), 입력 부재(null)를 구분하며 누락된 신호도 행을 유지한다. |

## 화면이 읽는 값

- `companies.rows`는 공통 시장 순위 순서다. `private_rank_market, private_rank_sector, private_rank_industry, sector_model_rank`에 각각 같은 이름의 `_n` 분모가 붙는다. 필터 전 해당 집단에서 실제 순위가 있는 대표 수다. 알려진 집단의 유효 수 0과 배정 미확정으로 분모를 모르는 null은 다르다.
- `sector_model_q, sector_model_g, sector_model_v, sector_model_total`과 순위 열은 처음부터 고정이다. 각 행의 `null_reasons`는 빈 점수·요인·지표·순위 열 이름을 생산자 사유에 연결한다. 기술 지표 사유는 여러 개일 수 있어 배열이다. 날짜·분류 결측은 `classification_reason`과 유효 기간으로 판별한다. 숫자 0은 유효한 값이다.
- `sort_orders.by_field[열][asc 또는 desc]`가 가리키는 `sort_orders.orders`의 배열은 기업 표의 0부터 시작하는 행 번호다. 숫자는 십진수 순서, 동점은 종목 기호·순위 키 순서이며 null은 양방향 모두 마지막이다. 같은 순열은 한 번만 싣는다. 필터는 이 순서를 보존해 해당 행만 표시한다. 섹터 모형 기본 순서는 `sector_model_order`에도 회사 ID로 제공한다.
- `group_index`는 기준값 100의 최초 거래일, 구성 기준일, 산식 판·시계열 판, 평가 가능한 쌍과 구성원 수, 일별 값·MA5·MA20, 「현재 구성 기준 · 과거 구성 변화 미반영」을 제공한다. 과거 구성 예외의 적용 범위는 표시용 지수다. 한 기업의 종가가 없는 날은 #654의 실제 쌍과 분모를 따른다. 대표의 신원을 확정하지 못한 명부는 지수 표를 비우고 `REPRESENTATIVE_IDENTITY_INCOMPLETE`를 보낸다.

## 압축 전 실측

합성 운영 504곳, 36개 그룹 × 60거래일(지수 행 2,160개), 가격 경고등 2행을 사용했다. UTF-8 JSON 마지막 개행을 포함한 실제 전달 길이다.

| 합성 조건 | 압축 전 JSON | gzip |
|---|---:|---:|
| QG 단계, 섹터 V·종합과 기술 지표 대기 | 763,634 B | 118,442 B |
| QGV 단계, 기술 다섯 열·개별 요인과 정렬 순열 채움 | 807,656 B | 226,271 B |

두 표본 모두 900,000 B 이하다. 첫 실자료의 크기는 Main의 비공개 생산 영수증에서 확인한다. `exceeds_half`는 압축 전 900,000 B **초과**에서 참이 된다. 압축 전이나 저장 크기가 1,800,000 B를 초과하면 자산 교체 전에 중단한다.
