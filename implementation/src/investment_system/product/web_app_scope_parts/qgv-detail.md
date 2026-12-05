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
