# 기업 QGV 요인 상세 (부품 C)

기업 상세를 열 때 `IS2ScopeParts.qgvDetail.load({ QgvOfficial, SecQgv2, fetch })`를 호출한다. 기존 사이트의 두 판독기와 같은 출처 전용 fetch를 전달한다. 정상이어도 페이지를 열자마자 읽을 필요는 없다. 공식 파일이 있으면 SEC 요인 파일까지 최대 2회 요청한다. 한 번 받은 결과의 `company(companyId)`는 추가 요청 없이 여러 기업을 조회한다.

| 결과 | 표시 |
| --- | --- |
| load가 NOT_COLLECTED | 공식 파일 수집 전(404) |
| load가 UNAVAILABLE | 게시본 확인 불가 |
| load가 AVAILABLE | publicationId와 company 함수 |
| company가 OUTSIDE_SCOPE | 해당 운영 모집단 범위 밖 |
| company가 IN_SCOPE | companyId, factors, sourceState, sourceReasons, acquiredAt |

각 요인은 `{id, score, reason, basis, state, metrics}`이다. score와 reason은 공식 게시본 값을 사용한다. state는 **원지표** 상태다. Q·G는 SEC 판독기의 일반/금융 유형별 SUBMETRICS 순서로 `{id, value, state}`를 돌려준다. 원지표 0은 0으로, 누락은 null/METRIC_MISSING으로 표시한다. 금융업 비적용 요인은 NOT_APPLICABLE_PROFILE이다. V는 게시된 요인 점수·사유까지만 표시한다(RAW_NOT_PUBLIC). 원지표의 LIVE/STALE은 SEC 판독 시점, sourceReasons는 공식 게시 시점의 출처 사유다.

SEC 입력을 게시본의 원문 SHA-256, 기준 시각, 계산 판과 대조한다. 파일 미게시·읽기 실패·판 불일치는 각각 SOURCE_NOT_PUBLISHED, SOURCE_UNAVAILABLE, SOURCE_VERSION_DIFFERS다. 기업 식별 또는 수령 시각 불일치는 SOURCE_IDENTITY_DIFFERS다. 각 경우 점수는 남기고 원지표는 비운다. 기록이 NOT_AVAILABLE 또는 WITHDRAWN인 경우 해당 상태를 표시한다. 받은 값을 DOM·기기 저장소에 쓰는 동작은 호출 화면의 책임이다.

합성 예시는 `qgv-detail.test.js`의 example()이다. 해당 파일을 node로 실행하면 두 기존 판독기로 일반·금융·미수집·범위 밖·해시 불일치를 재현한다.

### 원지표 선택과 집단 분포

`inventory(companyId, selection)`은 일반·금융의 공식 Q·G 입력 23개와 보조 자료 10개, V의 평가 입력 및 개인용 배수 7개를 요인별로 반환한다. `officialInput`은 해당 기업의 공식 입력, `applicable`은 회계 유형 적용 여부, `selected`는 사용자가 펼칠 표시 선택이다. selection의 키는 요인 ID이고 값은 원지표 ID 배열이다. 공식 23.1의 점수·순위는 원래 게시본에서 읽는다. 원지표별 점수가 게시되기 전에는 null과 SUBMETRIC_SCORE_NOT_PUBLISHED를 제공한다. 평가 배수의 공식 공개 공급원이 같은 기준일의 사용 허가된 값을 게시하면 연결할 수 있다. 현재 공개 배수는 PUBLIC_MULTIPLE_NOT_PUBLISHED다.

`detail(companyId, factorId, metricId)`는 한 기업의 값과 운영 시장·같은 섹터·같은 하위 산업의 이름, 구성 수, 유효 수, 평균, 중앙값, 구성 기업별 원값을 반환한다. 비교 단위는 운영 명부의 기업 키다. 집단별 유효 수가 5 미만이면 수만 표시하고 분포·중앙값·평균을 비운다. 시장의 명부는 공식본에서 TARGET 행을 뺀 명부다. 분류가 필요하면 load의 두 번째 인수에 `classification={publicationId,evaluationDay,version,byCompany}`를 제공한다. 각 기업 키에 날짜 유효성을 확인한 sector·industry를 {id,name} 또는 null로 전달한다. 기존 화면이 받은 판독기의 공식 payload도 publication 인수로 재사용할 수 있다. 수치 단위는 원값에 명시하며 세 집단과 기업을 동일 단위로 표시한다.

비공개 화면은 기존 인증 경계 안에서 검증한 생산자 값을 메모리에서 `privateDetail(snapshot,expected,companyId,factorId,metricId)`에 넘긴다. expected는 boundary(OWNER_PRIVATE 또는 시험용 SYNTHETIC), publicationId, priceDay다. snapshot은 같은 세 필드, priceSource(KIS 또는 SYNTHETIC), 운영 rows를 담는다. 각 행은 companyId·publicationId·priceDay·sector·industry 및 metrics를 제공한다. 각 metrics 값은 {value,reason}이다. 한 세대·기준일·출처로 고정한 인증 측 호출자가 모집단 전체를 전달한다. 이 함수는 운송·인증을 수행하지 않으며 기존 비공개 생산자와의 실제 연결은 Main 담당이다. 공개 load와 비공개 함수 사이에는 상태 공유가 없다.

공개 게시 파일별 실측·선택 목록의 근거와 합성 504 크기 견적은 [공개 QGV 원지표 재고](qgv-inventory-size.md)에 있다.

#702의 valuation-multiple-view/1을 전달할 때 각 인증 측 행의 multipleView에 생산자 결과를 두고 expected.cutoff를 고정한다. PRIVATE·KIS·기준일·cutoff·단위를 확인한 뒤 십진 문자열을 표시 숫자로 변환한다. 배당수익률의 단위는 퍼센트다. 동일 기업·동일 세대의 행에 넣는 연결은 인증 측에서 검증한다.
