# 사건 전후 종가 변화 · 대기열 18
event-price-response/1의 calculate(group, snapshot, company, evidence)는 companyEvents 사건 묶음, market_snapshot.snapshot, company_prices의 해당 기업 자료를 RAM에서 읽는다.

- 원공시의 SEC 접수일 filing_date가 거래일이면 당일, 휴장이면 다음 거래일이다. 정정은 원공시 묶음에 남고 원공시가 없으면 ORIGINAL_UNAVAILABLE이다. event_date는 사건 발생일로 표시할 수 있다. 계산 창은 날짜 기준이다. 접수일 종가가 공시 내용을 반영했는지는 접수 시각에 따라 달라지며 현 달력으로는 구분할 수 없다.
- 거래 달력은 사건일 전 한 거래일부터 이후 다섯 거래일까지 포함해야 두 창이 모두 계산된다. −1 종가에서 +1·+5 종가까지의 가격 수익률은 끝/시작−1이다. 시장 초과는 기업과 시장의 같은 창 수익률 차이다. 값은 소수이며 각각 %와 %p로 표시한다.
- 기업은 RAW 또는 SPLIT_ADJUSTED 및 통화가 필요하다. RAW에서는 호출자가 해당 기간을 빠짐없이 확인한 splitDays를 제공해야 한다. 빈 배열은 확인된 분할 없음이다. 시작 종가 이후 끝 종가까지 분할이 있거나 확인이 불가능하면 null과 사유를 반환한다. haltedDays는 명시적으로 알려진 거래 정지일이다.
- 시장은 snapshot.market의 날짜별 완결 봉을 사용한다. 시장 봉의 close는 공급 계약의 양수 유한 숫자이고 기업 봉은 숫자 또는 십진 문자열이다. 호출자가 확인한 marketCurrency와 marketReturnType(PRICE)이 필요하다. 스냅샷에서 확인할 수 없는 기준을 추정하지 않는다. 재기준 지수는 계열 내부 비율만 사용한다. 창 안 시장 봉이 빠지거나 미완결이거나 기준 시각 이후 제공된 경우 시장 비교만 비운다. 섹터 선택은 분류 공급 전까지 SECTOR_UNASSIGNED이다.
- 반환 basis·currency·returnType으로 배당 미반영 기준을 표시한다. 사건 줄의 값과 결측 사유는 data-ram-price 텍스트로 표시한다.
