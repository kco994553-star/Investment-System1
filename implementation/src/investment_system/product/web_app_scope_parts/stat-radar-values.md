# 스탯창 레이더와 같은 유형 평균 (부품 D)

화면 연결점은 `IS2ScopeParts.statRadarValues.load(view)`입니다. 호출자가 현재 선택한 `companyId`와 **인증된 비공개 자료에서 만든 RAM 판독 함수** `readRadar(companyId)`를 넘깁니다. 함수는 호출당 한 번 읽습니다. 현재 운영 팩의 세 가격축·비교 표 확장은 생산자 인계 대기 중입니다. 이 어댑터는 파일·경로를 추가하지 않으며 팩 판독기에 연결될 때까지 합성 입력으로 사용할 수 있습니다.

- 입력은 `{companyId, state, asOf, axes, comparisons}`입니다. `asOf`는 평가일 YYYY-MM-DD, 상태는 LIVE 또는 STALE입니다. 축은 q, g, v, price_stability, drawdown_defense, relative_strength 순입니다. 각 값은 생산자가 넘긴 0~100 표시 점수 또는 null과 사유 코드입니다. 원가격·원수익률은 받지 않습니다.
- 비교 표에는 market, sector, subindustry, same_type 항목이 있습니다. 항목은 `{key, reason:null, axes}`이고 매 축에 실제 유효 발행사 수 n이 있습니다. 키가 미확정이면 `{key:null, reason}`을 넘깁니다. 시장 키는 operating입니다. 산업 미배정 또는 유효 동료 5곳 미만이면 그 선만 비웁니다. 섹터와 시장은 각각의 키·분모로 함께 반환합니다. market이 없는 이전 팩은 MARKET_COMPARISON_PENDING을 반환합니다.
- 같은 유형 평균의 key는 평가일의 확정 대표 유형, version은 company-display-type/2026-12-05.3입니다. 생산자가 대상 발행사와 중복 상장을 제외하고 같은 판·평가일·확정 대표 유형의 유효 점수로 축별 산술평균을 정합니다. 경기민감은 지정 업종이면서 5년 매출 성장률 변동성 백분위 ≥70인 화면 기준입니다. 유형 미확정은 TYPE_UNCONFIRMED로 비웁니다. 0~4곳이면 해당 축은 null, PEER_COUNT_LT_5와 n입니다. 5곳부터 값을 표시할 수 있습니다.
- 성공 반환은 같은 상태·평가일과 순서가 고정된 축 배열입니다. 회사 축 행은 `{axis,value,reason}`, 비교 행은 여기에 n이 붙습니다. 결측 축은 꼭짓점을 비워 둡니다. 회사·비교 점수나 공식 순위를 다시 계산하지 않습니다.
- 명부 밖은 OUT_OF_SCOPE, 수집 전은 NOT_COLLECTED, 판독 실패는 UNAVAILABLE입니다. 처음 두 상태는 판독기가 명시해야 합니다. 회사 키 불일치나 형식 오류는 UNAVAILABLE이며 오류 원문을 내보내지 않습니다. 스탯창 비교 표 확장 전에는 수집 전이 확인된 경우만 NOT_COLLECTED를 씁니다.

`stat-radar-values.test.js`의 fixture()가 합성 예시입니다. 같은 디렉터리에서 `node stat-radar-values.test.js`로 확인합니다.

12/6 결정에 따라 새 레이더는 반환값 `lines`의 회사·시장·섹터·하위 산업 네 선을 그립니다. 생산자는 회사명 `companyName`과 세 집단 각각의 `comparisons[scope].median = {name, members, axes}`를 제공합니다. name은 평가일 분류 체계의 실제 표시 이름, members는 대상 자신을 제외한 고유 비교 발행사 수, 각 축의 n은 그중 해당 축에 유효한 수입니다. 범례는 scope·name·members, 축 상세는 value·n·reason을 사용합니다. 회사선은 COMPANY, 세 비교선의 statistic은 모두 MEDIAN입니다. 중앙값과 기존 평균은 같은 축별 유효 집합을 사용합니다. 5곳 미만인 축만 PEER_COUNT_LT_5로 비웁니다.

기존 호출자가 쓰는 `comparisons`와 same_type은 축별 산술평균 계약입니다. 중앙값 표가 없는 이전 팩에서 새 선은 MEDIAN_NOT_PUBLISHED이며 평균으로 채우지 않습니다. 분류 미확정선은 원 사유와 null입니다. 포트폴리오의 지표별 동료 평균은 자체 계약을 따릅니다.
